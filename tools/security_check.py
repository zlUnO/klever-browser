#!/usr/bin/env python3
"""Automated static security audit helper for Klever Browser (stdlib-only)."""
import re
import sys
from pathlib import Path

RULES = [
    ("unsafe_ssl_bypass", re.compile(r"ServerCertificateValidationCallback|ignore-certificate-errors", re.I)),
    ("disable_web_security", re.compile(r"--disable-web-security", re.I)),
    ("allow_insecure_content", re.compile(r"--allow-running-insecure-content", re.I)),
    ("hardcoded_github_token", re.compile(r"ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}")),
    ("hardcoded_openai_key", re.compile(r"sk-[A-Za-z0-9]{28,}")),
    ("query_token_leak", re.compile(r'QueryString\["token"\]')),
]

def main():
    root = Path(__file__).resolve().parent.parent
    findings = []
    targets = list((root / "src").rglob("*.cs")) + list((root / "server").rglob("*.py"))
    for p in targets:
        text = p.read_text(encoding="utf-8", errors="ignore")
        rel = p.relative_to(root).as_posix()
        for rule_name, rx in RULES:
            for m in rx.finditer(text):
                line = text.count("\n", 0, m.start()) + 1
                findings.append(f"{rel}:{line}: [{rule_name}] {m.group(0)[:60]}")

    print(f"Klever Security Audit: scanned={len(targets)} files, findings={len(findings)}")
    for f in findings:
        print("  [SEC]", f)
    sys.exit(1 if findings else 0)

if __name__ == "__main__":
    main()
