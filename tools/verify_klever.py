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



# === 2c. Lightweight C# method signature & argument type checker (CS1501 / CS1503) ===
def _strip_comments_and_strings(text: str) -> str:
    """Replace C# comments & string/char literals with spaces while preserving newlines."""
    out = []
    i, n = 0, len(text)
    while i < n:
        c = text[i]
        nxt = text[i + 1] if i + 1 < n else ""
        if c == "/" and nxt == "/":
            while i < n and text[i] != "\n":
                out.append(" "); i += 1
        elif c == "/" and nxt == "*":
            out.append("  "); i += 2
            while i < n and not (text[i] == "*" and (i + 1 < n and text[i + 1] == "/")):
                out.append("\n" if text[i] == "\n" else " "); i += 1
            if i < n:
                out.append("  "); i += 2
        elif c == '"' and text[i:i+3] == '"""':
            out.append("   "); i += 3
            while i < n and text[i:i+3] != '"""':
                out.append("\n" if text[i] == "\n" else " "); i += 1
            if i < n:
                out.append("   "); i += 3
        elif c == "@" and nxt == '"':
            out.append("  "); i += 2
            while i < n:
                if text[i] == '"' and (i + 1 < n and text[i + 1] == '"'):
                    out.append("  "); i += 2
                elif text[i] == '"':
                    out.append(" "); i += 1; break
                else:
                    out.append("\n" if text[i] == "\n" else " "); i += 1
        elif c == '"':
            out.append(" "); i += 1
            while i < n:
                if text[i] == "\\":
                    out.append("  "); i += 2
                elif text[i] == '"':
                    out.append(" "); i += 1; break
                else:
                    out.append("\n" if text[i] == "\n" else " "); i += 1
        elif c == "'":
            out.append(" "); i += 1
            while i < n:
                if text[i] == "\\":
                    out.append("  "); i += 2
                elif text[i] == "'":
                    out.append(" "); i += 1; break
                else:
                    out.append("\n" if text[i] == "\n" else " "); i += 1
        else:
            out.append(c); i += 1
    return "".join(out)


def _norm_type(t: str) -> str:
    t = t.strip()
    t = re.sub(r"\b(ref|out|in|params|this|scoped)\s+", "", t)
    t = t.rstrip("?").strip()
    if t.startswith("Klever."):
        t = t[7:]
    if t in ("Int32", "System.Int32"):
        return "int"
    if t in ("String", "System.String"):
        return "string"
    if t in ("Boolean", "System.Boolean"):
        return "bool"
    if t in ("Double", "System.Double"):
        return "double"
    return t


def _split_top_args(arg_str: str):
    if not arg_str.strip():
        return []
    args, cur, depth = [], [], 0
    in_str = None
    i, n = 0, len(arg_str)
    while i < n:
        c = arg_str[i]
        if in_str:
            cur.append(c)
            if c == "\\" and in_str == '"':
                if i + 1 < n:
                    cur.append(arg_str[i + 1]); i += 1
            elif c == in_str:
                in_str = None
        else:
            if c in ('"', "'"):
                in_str = c; cur.append(c)
            elif c in "([{<":
                depth += 1; cur.append(c)
            elif c in ")]}>":
                depth -= 1; cur.append(c)
            elif c == "," and depth == 0:
                args.append("".join(cur).strip()); cur = []
            else:
                cur.append(c)
        i += 1
    if cur:
        args.append("".join(cur).strip())
    return args


def check_cs_method_signatures(root: Path, cs_files, errors: list, warnings: list) -> int:
    # Build signature table: name -> list of (min_args, max_args, [param_types], rel_def)
    sig_table: dict[str, list[tuple[int, int, list[str], str]]] = {}
    decl_re = re.compile(
        r"(?:^|\n)[ \t]*(?:(?:public|private|protected|internal|static|async|virtual|override|new|sealed|partial)\s+)*"
        r"([A-Za-z_][\w<>,\.\?\s\[\]]*?)\s+([A-Za-z_]\w*)\s*\(([^;{}()]*)\)\s*(?:\{|=>)",
        re.M,
    )
    skip_names = {
        "if", "for", "foreach", "while", "switch", "catch", "using", "lock",
        "return", "throw", "new", "typeof", "nameof", "sizeof", "when",
        "Browser", "KleverTabPreviewForm", "KleverMediaPopupForm", "KleverQuickMenuForm",
    }

    for p in cs_files:
        raw = p.read_text(encoding="utf-8-sig")
        clean = _strip_comments_and_strings(raw)
        rel = p.relative_to(root).as_posix()
        for m in decl_re.finditer(clean):
            ret_t, mname, params_raw = m.group(1).strip(), m.group(2), m.group(3).strip()
            if mname in skip_names or ret_t in ("return", "new", "else", "var"):
                continue
            params = _split_top_args(params_raw)
            ptypes: list[str] = []
            req = 0
            for prm in params:
                has_default = "=" in prm
                p_no_def = prm.split("=", 1)[0].strip()
                parts = p_no_def.split()
                if len(parts) < 2:
                    continue
                pt = _norm_type(" ".join(parts[:-1]))
                ptypes.append(pt)
                if not has_default:
                    req += 1
            sig_table.setdefault(mname, []).append((req, len(ptypes), ptypes, rel))

    # Focus strict CS1503/CS1501 checks on our core domain methods that take strongly-typed args
    strict_types = {"Tab", "int", "string", "bool", "double"}
    # Build per-file variable type map from simple declarations (best-effort)
    var_decl_re = re.compile(
        r"\b(Tab|int|string|bool|double|JsonElement)\??\s+([a-z_A-Z]\w*)\s*(?:=|;|,|\))"
    )
    var_tab_re = re.compile(
        r"\bvar\s+([a-z_A-Z]\w*)\s*=\s*(?:tabs\.(?:FirstOrDefault|LastOrDefault|Find|First|Last)|selected\b)"
    )
    call_re = re.compile(r"(?<![\.\w])([A-Za-z_]\w*)\s*\(([^;{}]*)\)")

    def infer_arg_type(arg: str, vmap: dict[str, str]) -> str | None:
        a = arg.strip()
        if not a:
            return None
        # Named arg: name: expr
        if ":" in a and re.match(r"^[a-zA-Z_]\w*\s*:", a):
            a = a.split(":", 1)[1].strip()
        if a in ("true", "false"):
            return "bool"
        if re.match(r"^-?\d+$", a):
            return "int"
        if re.match(r"^-?\d+\.\d+$", a):
            return "double"
        if a.startswith('"') or a.startswith('@"') or a.startswith('$"'):
            return "string"
        if re.match(r"^[a-zA-Z_]\w*$", a):
            return vmap.get(a)
        if a == "selected":
            return "Tab"
        return None

    def types_incompatible(expected: str, actual: str) -> bool:
        if expected == actual:
            return False
        if expected == "object" or actual == "object":
            return False
        if expected == "double" and actual == "int":
            return False
        # High-signal incompatibilities
        if expected == "Tab" and actual in ("int", "string", "bool", "double"):
            return True
        if actual == "Tab" and expected in ("int", "string", "bool", "double"):
            return True
        if expected == "int" and actual in ("string", "bool"):
            return True
        if expected == "string" and actual in ("int", "bool", "double"):
            return True
        if expected == "bool" and actual in ("int", "string", "double"):
            return True
        return False

    # Only check methods that have unambiguous single-file/Browser-like names (avoid generic Make/Update/etc.)
    checked_calls = 0
    for p in cs_files:
        raw = p.read_text(encoding="utf-8-sig")
        rel = p.relative_to(root).as_posix()
        # Collect var types across file (scoped safely only for unambiguous names like `id` / `tb` / `tab`)
        clean = _strip_comments_and_strings(raw)
        vmap: dict[str, str] = {"selected": "Tab"}
        # Build per-line checking using a rolling local map inside KleverPopups.cs & all files
        lines_raw = raw.splitlines()
        lines_clean = clean.splitlines()
        for ln_idx, line_c in enumerate(lines_clean, 1):
            for vm in var_decl_re.finditer(line_c):
                vmap[vm.group(2)] = vm.group(1)
            for tm in var_tab_re.finditer(line_c):
                vmap[tm.group(1)] = "Tab"
            # Check explicit parameter declarations inside lambdas: (cmd, id) =>
            if "Action<string, int>" in line_c:
                pass
            if "=> {" in line_c or re.search(r"\(\s*cmd\s*,\s*id\s*\)", line_c):
                vmap["id"] = "int"
                vmap["cmd"] = "string"

            for cm in call_re.finditer(line_c):
                mname = cm.group(1)
                if mname not in sig_table or mname in skip_names:
                    continue
                # Skip method declarations themselves
                prefix = line_c[:cm.start()].strip()
                if re.search(r"\b(void|Task|bool|int|string|double|Tab|static|async|private|public|internal|override)\s*$", prefix):
                    continue
                # Focus on high-signal single-target Klever methods (e.g. CloseTab, ApplyEqPresetToTab, ShowTabPreview, etc.)
                cands = sig_table[mname]
                # Only run strict check when all overloads have same arg types or unique signature for domain verbs
                if mname not in {
                    "CloseTab", "ApplyEqPresetToTab", "InvalidateWinterTabCache",
                    "ShowTabPreview", "ShowMediaPopup", "ShowQuickMenu",
                    "HandleTabPreviewMessage", "HandleMediaPopupMessage", "HandleQuickMenuMessage",
                }:
                    continue
                raw_args_line = lines_raw[ln_idx - 1]
                # Extract matching paren args from original line
                pos = raw_args_line.find(mname + "(")
                if pos < 0:
                    continue
                start_a = pos + len(mname) + 1
                depth = 1
                j = start_a
                while j < len(raw_args_line) and depth > 0:
                    if raw_args_line[j] == "(":
                        depth += 1
                    elif raw_args_line[j] == ")":
                        depth -= 1
                    j += 1
                if depth != 0:
                    continue
                args = _split_top_args(raw_args_line[start_a:j - 1])
                checked_calls += 1

                # Match against candidates
                matched_count = [c for c in cands if c[0] <= len(args) <= c[1]]
                if not matched_count:
                    expected_desc = " or ".join(f"{c[0]}..{c[1]}" if c[0] != c[1] else f"{c[0]}" for c in cands)
                    errors.append(
                        f"{rel}:{ln_idx}: CS1501 '{mname}' expects {expected_desc} arg(s), got {len(args)}"
                    )
                    continue

                # Check types against matching arity candidate(s)
                if len(matched_count) == 1:
                    _, _, ptypes, def_rel = matched_count[0]
                    for idx, (exp_t, arg_expr) in enumerate(zip(ptypes, args)):
                        if exp_t not in strict_types:
                            continue
                        act_t = infer_arg_type(arg_expr, vmap)
                        if act_t and types_incompatible(exp_t, act_t):
                            errors.append(
                                f"{rel}:{ln_idx}: CS1503 '{mname}' arg {idx + 1} ('{arg_expr}') is '{act_t}', expected '{exp_t}' (defined in {def_rel})"
                            )
    return checked_calls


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

    # 2c. Lightweight C# method signature & argument type check (CS1501 / CS1503)
    checked_calls = check_cs_method_signatures(root, cs_files, errors, warnings)

    # 2d. Verify Browser.cs styles[] and scripts[] match real ui/*.css and ui/*.js files
    if browser_path.exists():
        btxt = browser_path.read_text(encoding="utf-8")
        st_m = re.search(r"string\[\]\s+styles\s*=\s*\[(.*?)\];", btxt, re.S)
        sc_m = re.search(r"string\[\]\s+scripts\s*=\s*\[(.*?)\];", btxt, re.S)
        if st_m:
            st_names = re.findall(r'"([^"]+)"', st_m.group(1))
            for nm in st_names:
                fp = root / "ui" / f"{nm}.css"
                if not fp.exists():
                    errors.append(f"Browser.cs styles[]: missing ui/{nm}.css")
        if sc_m:
            sc_names = re.findall(r'"([^"]+)"', sc_m.group(1))
            for nm in sc_names:
                fp = root / "ui" / f"{nm}.js"
                if not fp.exists():
                    errors.append(f"Browser.cs scripts[]: missing ui/{nm}.js")
            # Ensure icons.js is loaded when present
            if (root / "ui" / "icons.js").exists() and "icons" not in sc_names:
                errors.append("Browser.cs scripts[]: ui/icons.js exists but is not listed in scripts[]")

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

    # 7. Python tools and server py_compile
    py_files = sorted(list((root / "tools").glob("*.py")) + list((root / "server").glob("*.py")))
    for p in py_files:
        try:
            py_compile.compile(str(p), doraise=True)
        except py_compile.PyCompileError as ex:
            errors.append(f"{p.relative_to(root)}: {ex}")

    # 8. release.bat strict ASCII + CRLF + 0 multi-line if() (optional on CI)
    bat_path = root / "release.bat"
    if bat_path.exists():
        bat_bytes = bat_path.read_bytes()
        if bat_bytes.startswith(b"\xef\xbb\xbf"):
            errors.append("release.bat: UTF-8 BOM detected")
        if not all(x in (9, 10, 13) or 32 <= x <= 126 for x in bat_bytes):
            errors.append("release.bat: non-ASCII or control byte detected")
        bare_lf = sum(1 for i, x in enumerate(bat_bytes) if x == 10 and (i == 0 or bat_bytes[i - 1] != 13))
        if bare_lf != 0:
            errors.append(f"release.bat: {bare_lf} bare LF line endings")
        for ln in bat_bytes.decode("ascii", errors="ignore").splitlines():
            if re.match(r"^\s*if\b", ln, re.I) and ln.rstrip().endswith("("):
                errors.append(f"release.bat: multi-line if() block: {ln}")

    # 9. Verify Browser.cs styles[] and scripts[] match existing ui/*.css and ui/*.js
    browser_cs = root / "src/Core/Browser.cs"
    if browser_cs.exists():
        btxt = browser_cs.read_text(encoding="utf-8-sig")
        for arr_name, ext in (("styles", ".css"), ("scripts", ".js")):
            m = re.search(rf"string\[\]\s+{arr_name}\s*=\s*\[(.*?)\];", btxt, re.S)
            if not m:
                errors.append(f"src/Core/Browser.cs: missing {arr_name}[] array")
                continue
            entries = re.findall(r'"([^"]+)"', m.group(1))
            seen = set()
            for name in entries:
                if name in seen:
                    errors.append(f"src/Core/Browser.cs: duplicate '{name}' in {arr_name}[]")
                seen.add(name)
                if not (root / "ui" / f"{name}{ext}").exists():
                    errors.append(f"src/Core/Browser.cs: {arr_name}[] references missing ui/{name}{ext}")

    # 10. Automated static security audit (tools/security_check.py)
    sec_script = root / "tools/security_check.py"
    if sec_script.exists():
        sr = subprocess.run([sys.executable, str(sec_script)], capture_output=True, text=True)
        if sr.returncode != 0:
            errors.append(f"tools/security_check.py failed:\n{sr.stdout.strip()}")

    print(
        f"Klever Static Verifier: version={ver}, lock={lock_size}B, "
        f"cs={len(cs_files)} ({total_try} try), js={len(js_files)}, css={len(css_files)}, "
        f"wf={len(wf_files)}, py={len(py_files)}, sig_calls={checked_calls}, warnings={len(warnings)}, errors={len(errors)}"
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
