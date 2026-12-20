#!/usr/bin/env python3
"""Minimal stdlib-only CLI & MCP stdio wrapper for Klever Browser AgentBridge."""
import argparse
import json
import os
import sys
import urllib.request
from pathlib import Path


def load_agent_info():
    candidates = [
        Path(os.environ.get("LOCALAPPDATA", "")) / "Klever" / "Profile" / "agent.json",
        Path.cwd() / "Profile" / "agent.json",
    ]
    for p in candidates:
        if p.exists():
            return json.loads(p.read_text(encoding="utf-8"))
    raise FileNotFoundError("agent.json not found. Start Klever with the AgentBridge enabled.")


def call_api(info, path, payload=None):
    url = f"http://{info['host']}:{info['port']}{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(
        url,
        data=data,
        method="POST" if data is not None else "GET",
        headers={
            "Authorization": f"Bearer {info['token']}",
            "Content-Type": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8"))


def run_mcp_stdio(info):
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        msg = json.loads(line)
        mid = msg.get("id")
        method = msg.get("method", "")
        if method == "initialize":
            out = {"jsonrpc": "2.0", "id": mid, "result": {"protocolVersion": "2024-11-05", "serverInfo": {"name": "klever-browser", "version": info.get("version", "2.3.0")}}}
        elif method == "tools/list":
            out = {
                "jsonrpc": "2.0",
                "id": mid,
                "result": {
                    "tools": [
                        {"name": "klever_status", "description": "Get Klever status"},
                        {"name": "klever_tabs", "description": "List open tabs"},
                        {"name": "klever_open", "description": "Open URL in new tab"},
                        {"name": "klever_dom_read", "description": "Read active page DOM snapshot"},
                        {"name": "klever_click", "description": "Click CSS selector"},
                        {"name": "klever_type", "description": "Type text into CSS selector"},
                        {"name": "klever_screenshot", "description": "Capture PNG screenshot (base64)"},
                    ]
                },
            }
        elif method == "tools/call":
            params = msg.get("params", {})
            name = params.get("name", "")
            args = params.get("arguments", {})
            mapping = {
                "klever_status": ("/status", None),
                "klever_tabs": ("/tabs", None),
                "klever_open": ("/open", args),
                "klever_dom_read": ("/dom-read", None),
                "klever_click": ("/click", args),
                "klever_type": ("/type", args),
                "klever_screenshot": ("/screenshot", None),
            }
            if name in mapping:
                ep, pl = mapping[name]
                res = call_api(info, ep, pl)
                out = {"jsonrpc": "2.0", "id": mid, "result": {"content": [{"type": "text", "text": json.dumps(res, ensure_ascii=False)}]}}
            else:
                out = {"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": f"Unknown tool: {name}"}}
        else:
            out = {"jsonrpc": "2.0", "id": mid, "result": {}}
        sys.stdout.write(json.dumps(out, ensure_ascii=False) + "\n")
        sys.stdout.flush()


def main():
    p = argparse.ArgumentParser(description="Klever Browser Agent CLI (127.0.0.1 only)")
    p.add_argument("--agent-status", action="store_true")
    p.add_argument("--agent-list-tabs", action="store_true")
    p.add_argument("--agent-open", metavar="URL")
    p.add_argument("--agent-eval-dom-read", action="store_true")
    p.add_argument("--agent-click", metavar="SELECTOR")
    p.add_argument("--agent-type", nargs=2, metavar=("SELECTOR", "TEXT"))
    p.add_argument("--agent-screenshot", action="store_true")
    p.add_argument("--agent-mcp-stdio", action="store_true")
    args = p.parse_args()

    info = load_agent_info()
    if args.agent_mcp_stdio:
        run_mcp_stdio(info)
        return
    if args.agent_status:
        res = call_api(info, "/status")
    elif args.agent_list_tabs:
        res = call_api(info, "/tabs")
    elif args.agent_open:
        res = call_api(info, "/open", {"url": args.agent_open})
    elif args.agent_eval_dom_read:
        res = call_api(info, "/dom-read")
    elif args.agent_click:
        res = call_api(info, "/click", {"selector": args.agent_click})
    elif args.agent_type:
        res = call_api(info, "/type", {"selector": args.agent_type[0], "text": args.agent_type[1]})
    elif args.agent_screenshot:
        res = call_api(info, "/screenshot")
    else:
        res = call_api(info, "/status")
    print(json.dumps(res, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
