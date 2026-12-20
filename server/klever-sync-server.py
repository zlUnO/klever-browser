#!/usr/bin/env python3
"""Minimal zero-dependency self-hosted E2E sync server for Klever Browser.
Stores ONLY opaque AES-256-GCM encrypted blobs per account token.
Endpoints:
  GET  /health
  POST /v1/register  -> {"account": "...", "token": "..."}
  GET  /v1/sync      -> returns encrypted blob + ETag header
  PUT  /v1/sync      -> accepts encrypted blob (supports If-Match optimistic locking)
"""
import hashlib
import json
import os
import secrets
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DATA_DIR = os.environ.get("KLEVER_SYNC_DATA", "./sync_data")
TOKENS_FILE = os.path.join(DATA_DIR, "tokens.json")
MAX_BYTES = int(os.environ.get("KLEVER_SYNC_MAX_BYTES", str(32 * 1024 * 1024)))
PORT = int(os.environ.get("PORT", "8787"))


def ensure_storage():
    os.makedirs(DATA_DIR, exist_ok=True)
    if not os.path.exists(TOKENS_FILE):
        with open(TOKENS_FILE, "w", encoding="utf-8") as f:
            json.dump({}, f)


def load_tokens():
    with open(TOKENS_FILE, "r", encoding="utf-8") as f:
        return json.load(f)


def save_tokens(tokens):
    tmp = TOKENS_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(tokens, f, indent=2)
    os.replace(tmp, TOKENS_FILE)


def blob_path(account_id: str) -> str:
    safe = hashlib.sha256(account_id.encode("utf-8")).hexdigest()[:32]
    return os.path.join(DATA_DIR, f"{safe}.klvsync")


def compute_etag(data: bytes) -> str:
    return f'"{hashlib.sha256(data).hexdigest()[:24]}"'


class SyncHandler(BaseHTTPRequestHandler):
    def _send_json(self, code: int, payload: dict):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _auth_account(self):
        auth = self.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            return None
        token = auth[7:].strip()
        if not token:
            return None
        token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
        return load_tokens().get(token_hash)

    def do_GET(self):
        if self.path == "/health":
            return self._send_json(200, {"ok": True, "service": "klever-sync-server"})

        if self.path == "/v1/sync":
            account = self._auth_account()
            if not account:
                return self._send_json(401, {"error": "unauthorized"})
            p = blob_path(account)
            if not os.path.exists(p):
                return self._send_json(404, {"error": "not_found"})
            with open(p, "rb") as f:
                data = f.read()
            etag = compute_etag(data)
            if self.headers.get("If-None-Match") == etag:
                self.send_response(304)
                self.send_header("ETag", etag)
                self.end_headers()
                return
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("ETag", etag)
            self.end_headers()
            self.wfile.write(data)
            return

        return self._send_json(404, {"error": "unknown_route"})

    def do_POST(self):
        if self.path == "/v1/register":
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(min(length, 4096)) if length > 0 else b"{}"
            try:
                body = json.loads(raw.decode("utf-8"))
            except Exception:
                body = {}
            account = str(body.get("account", "")).strip() or secrets.token_hex(6)
            token = "klv_" + secrets.token_urlsafe(32)
            token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
            tokens = load_tokens()
            tokens[token_hash] = account
            save_tokens(tokens)
            return self._send_json(201, {"account": account, "token": token})

        return self._send_json(404, {"error": "unknown_route"})

    def do_PUT(self):
        if self.path == "/v1/sync":
            account = self._auth_account()
            if not account:
                return self._send_json(401, {"error": "unauthorized"})
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > MAX_BYTES:
                return self._send_json(413, {"error": "invalid_size"})
            p = blob_path(account)
            if_match = self.headers.get("If-Match")
            if if_match and os.path.exists(p):
                with open(p, "rb") as f:
                    cur_etag = compute_etag(f.read())
                if if_match != cur_etag:
                    return self._send_json(412, {"error": "etag_mismatch", "etag": cur_etag})
            data = self.rfile.read(length)
            tmp = p + ".tmp"
            with open(tmp, "wb") as f:
                f.write(data)
            os.replace(tmp, p)
            etag = compute_etag(data)
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("ETag", etag)
            body = json.dumps({"ok": True, "etag": etag, "size": len(data)}).encode("utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return

        return self._send_json(404, {"error": "unknown_route"})

    def log_message(self, fmt, *args):
        print(f"[klever-sync] {self.address_string()} - {fmt % args}")


if __name__ == "__main__":
    ensure_storage()
    srv = ThreadingHTTPServer(("0.0.0.0", PORT), SyncHandler)
    print(f"Klever E2E Sync Server listening on http://0.0.0.0:{PORT}")
    srv.serve_forever()
