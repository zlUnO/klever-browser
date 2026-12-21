#!/usr/bin/env python3
"""Strict static contract verifier for Klever Browser (stdlib-only, CI-ready)."""
import re
import shutil
import subprocess
import sys
import py_compile
from pathlib import Path

try:
    import yaml
    HAS_YAML = True
except ImportError:
    HAS_YAML = False


def analyze_cs(code: str, path: Path):
    issues = []
    clean = []
    i, n, line = 0, len(code), 1
    while i < n:
        c = code[i]
        if c == "\n":
            line += 1
            clean.append("\n")
            i += 1
        elif c == "/" and i + 1 < n and code[i + 1] == "/":
            while i < n and code[i] != "\n":
                i += 1
        elif c == "/" and i + 1 < n and code[i + 1] == "*":
            i += 2
            while i + 1 < n and not (code[i] == "*" and code[i + 1] == "/"):
                if code[i] == "\n":
                    line += 1
                    clean.append("\n")
                i += 1
            i += 2
        elif (c == "$" and code[i + 1 : i + 4] == '"""') or code[i : i + 3] == '"""':
            if c == "$":
                i += 1
            q = 0
            while i < n and code[i] == '"':
                q += 1
                i += 1
            idx = code.find('"' * q, i)
            if idx == -1:
                issues.append(f"{path}:{line}: unclosed raw string literal")
                break
            line += code[i:idx].count("\n")
            i = idx + q
            clean.append('""')
        elif code[i : i + 3] in ('$@"', '@$"'):
            i += 3
            while i < n:
                if code[i] == "\n":
                    line += 1
                if code[i] == '"':
                    if i + 1 < n and code[i + 1] == '"':
                        i += 2
                    else:
                        i += 1
                        break
                else:
                    i += 1
            clean.append('""')
        elif code[i : i + 2] == '@"':
            i += 2
            while i < n:
                if code[i] == "\n":
                    line += 1
                if code[i] == '"':
                    if i + 1 < n and code[i + 1] == '"':
                        i += 2
                    else:
                        i += 1
                        break
                else:
                    i += 1
            clean.append('""')
        elif c == "'":
            sl = line
            i += 1
            while i < n:
                if code[i] == "\\":
                    i += 2
                elif code[i] == "\n":
                    issues.append(f"{path}:{sl}: literal newline in char literal")
                    line += 1
                    i += 1
                    break
                elif code[i] == "'":
                    i += 1
                    break
                else:
                    i += 1
            clean.append("''")
        elif c == '"' or (c == "$" and i + 1 < n and code[i + 1] == '"'):
            sl = line
            i += 2 if c == "$" else 1
            while i < n:
                if code[i] == "\\":
                    if i + 1 < n and code[i + 1] == "\n":
                        line += 1
                    i += 2
                elif code[i] == "\n":
                    issues.append(f"{path}:{sl}: literal newline in string literal")
                    line += 1
                    i += 1
                    break
                elif code[i] == '"':
                    i += 1
                    break
                else:
                    i += 1
            clean.append('""')
        else:
            clean.append(c)
            i += 1
    return "".join(clean), issues


def main():
    root = Path(__file__).resolve().parent.parent
    errors = []
    warnings = []

    # 1. C# files: braces, try/catch/finally, literal newlines, forbidden patterns, blocking .Wait()/.Result
    cs_files = sorted(root.rglob("*.cs"))
    total_try = 0
    for p in cs_files:
        raw = p.read_text(encoding="utf-8")
        rel = p.relative_to(root)
        if "ProtectedData" in raw:
            errors.append(f"{rel}: forbidden ProtectedData")
        if "Google Drive Sync" in raw:
            errors.append(f"{rel}: forbidden Google Drive Sync")

        clean, issues = analyze_cs(raw, rel)
        errors.extend(issues)

        for o, cl in (("{", "}"), ("(", ")")):
            bal = 0
            for ch in clean:
                if ch == o:
                    bal += 1
                elif ch == cl:
                    bal -= 1
                if bal < 0:
                    errors.append(f"{rel}: negative {o}{cl} balance")
                    break
            if bal != 0:
                errors.append(f"{rel}: unbalanced {o}{cl} ({bal})")

        t = len(re.findall(r"\btry\s*\{", clean))
        cf = len(re.findall(r"\b(catch|finally)\b", clean))
        if cf < t:
            errors.append(f"{rel}: more try ({t}) than catch/finally ({cf})")
        total_try += t

        # Flag untimed .Wait() calls (timeouted .Wait(TimeSpan...) is allowed on exit)
        if re.search(r"\.Wait\(\s*\)", clean):
            errors.append(f"{rel}: untimed blocking .Wait() detected")
        # Flag bare .Result (ignore DeltaPatcher.Result / m.Result = WinForms WndProc)
        for m in re.finditer(r"(?<!DeltaPatcher)(?<!\bm)\.Result\b(?!\s*=)", clean):
            warnings.append(f"{rel}: check potential blocking .Result")

    # 2. Overlay safety invariant
    browser_path = root / "src/Core/Browser.cs"
    if browser_path.exists():
        browser_cs = browser_path.read_text(encoding="utf-8")
        if '"#tabHoverCard"' not in browser_cs or '"#mediaMini"' not in browser_cs:
            errors.append("Browser.cs: missing lightweight popup guard for #tabHoverCard / #mediaMini")
        if "ResetShellOverlays()" not in browser_cs:
            errors.append("Browser.cs: missing ResetShellOverlays()")
    else:
        errors.append("Browser.cs: file not found")
    tabs_path = root / "src/Core/Tabs.cs"
    if tabs_path.exists():
        tabs_cs = tabs_path.read_text(encoding="utf-8")
        if "ResetShellOverlays()" not in tabs_cs:
            errors.append("Tabs.cs: SwitchTab must call ResetShellOverlays()")
    else:
        errors.append("Tabs.cs: file not found")

    # 2b. Rattle-style documented contracts (// requires: & // ensures:)
    req_count = 0
    ens_count = 0
    for p in cs_files:
        raw = p.read_text(encoding="utf-8")
        req_count += len(re.findall(r"//\s*requires:", raw))
        ens_count += len(re.findall(r"//\s*ensures:", raw))
    if req_count < 3 or ens_count < 3:
        errors.append(f"contracts: expected >=3 // requires: and // ensures: annotations, got {req_count}/{ens_count}")

    # 3. Project version & lockfile
    csproj_path = root / "Klever.csproj"
    if csproj_path.exists():
        csproj = csproj_path.read_text(encoding="utf-8")
        ver_m = re.search(r"<Version>(.*?)</Version>", csproj)
        ver = ver_m.group(1) if ver_m else "MISSING"
        if not re.match(r"^\d+\.\d+\.\d+$", ver):
            errors.append(f"Klever.csproj: non-SemVer version '{ver}'")
    else:
        ver = "MISSING"
        errors.append("Klever.csproj: file not found")
    lock_path = root / "packages.lock.json"
    if lock_path.exists():
        lock_size = lock_path.stat().st_size
        if lock_size != 888:
            errors.append(f"packages.lock.json size changed: {lock_size} (expected 888)")
    else:
        lock_size = 0
        warnings.append("packages.lock.json: not found (skipped)")

    # 4. JS syntax check via node --check (if node available)
    js_files = sorted((root / "ui").glob("*.js"))
    has_node = shutil.which("node") is not None
    if has_node:
        for p in js_files:
            r = subprocess.run(["node", "--check", str(p)], capture_output=True, text=True)
            if r.returncode != 0:
                errors.append(f"{p.relative_to(root)}: node --check failed: {r.stderr.strip()}")

    # 5. CSS brace balance
    css_files = sorted(list((root / "ui").glob("*.css")) + list((root / "site").glob("*.css")))
    for p in css_files:
        t = p.read_text(encoding="utf-8")
        if t.count("{") != t.count("}"):
            errors.append(f"{p.relative_to(root)}: unbalanced CSS braces")

    # 6. Workflows YAML check
    wf_files = sorted((root / ".github/workflows").glob("*.yml"))
    if HAS_YAML:
        for p in wf_files:
            try:
                yaml.safe_load(p.read_text(encoding="utf-8"))
            except Exception as ex:
                errors.append(f"{p.relative_to(root)}: YAML error: {ex}")

    # 7. Python tools py_compile
    py_files = sorted((root / "tools").glob("*.py"))
    for p in py_files:
        try:
            py_compile.compile(str(p), doraise=True)
        except py_compile.PyCompileError as ex:
            errors.append(f"{p.relative_to(root)}: {ex}")

    # 8. realese.bat strict ASCII + CRLF + 0 multi-line if() (optional on CI)
    bat_path = root / "realese.bat"
    if bat_path.exists():
        bat_bytes = bat_path.read_bytes()
        if bat_bytes.startswith(b"\xef\xbb\xbf"):
            errors.append("realese.bat: UTF-8 BOM detected")
        if not all(x in (9, 10, 13) or 32 <= x <= 126 for x in bat_bytes):
            errors.append("realese.bat: non-ASCII or control byte detected")
        bare_lf = sum(1 for i, x in enumerate(bat_bytes) if x == 10 and (i == 0 or bat_bytes[i - 1] != 13))
        if bare_lf != 0:
            errors.append(f"realese.bat: {bare_lf} bare LF line endings")
        for ln in bat_bytes.decode("ascii", errors="ignore").splitlines():
            if re.match(r"^\s*if\b", ln, re.I) and ln.rstrip().endswith("("):
                errors.append(f"realese.bat: multi-line if() block: {ln}")

    print(
        f"Klever Static Verifier: version={ver}, lock={lock_size}B, "
        f"cs={len(cs_files)} ({total_try} try), js={len(js_files)}, css={len(css_files)}, "
        f"wf={len(wf_files)}, py={len(py_files)}, warnings={len(warnings)}, errors={len(errors)}"
    )
    for w in warnings:
        print("  [WARN]", w)
    if errors:
        for e in errors:
            print("  [FAIL]", e)
        sys.exit(1)
    print("ALL STATIC INVARIANTS PASSED.")


if __name__ == "__main__":
    main()
