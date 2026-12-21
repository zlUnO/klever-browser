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
import re
import secrets
import threading
import time
from collections import defaultdict, deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DATA_DIR = os.environ.get("KLEVER_SYNC_DATA", "./sync_data")
TOKENS_FILE = os.path.join(DATA_DIR, "tokens.json")
MAX_BYTES = int(os.environ.get("KLEVER_SYNC_MAX_BYTES", str(32 * 1024 * 1024)))
PORT = int(os.environ.get("PORT", "8787"))

TOKENS_LOCK = threading.Lock()
RATE_LOCK = threading.Lock()
REGISTER_HITS = defaultdict(deque)  # ip -> deque[timestamp]
REGISTER_LIMIT = int(os.environ.get("KLEVER_REGISTER_RATE_LIMIT", "20"))
REGISTER_WINDOW_SEC = 60.0
ACCOUNT_RE = re.compile(r"^[a-zA-Z0-9._-]{3,64}$")


def ensure_storage():
    os.makedirs(DATA_DIR, exist_ok=True)
    with TOKENS_LOCK:
        if not os.path.exists(TOKENS_FILE):
            tmp = TOKENS_FILE + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump({}, f)
            os.replace(tmp, TOKENS_FILE)


def load_tokens():
    with TOKENS_LOCK:
        if not os.path.exists(TOKENS_FILE):
            return {}
        with open(TOKENS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)


def save_tokens_locked(tokens):
    tmp = f"{TOKENS_FILE}.{os.getpid()}.{threading.get_ident()}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(tokens, f, indent=2)
    os.replace(tmp, TOKENS_FILE)


MAX_TOKENS_FILE_BYTES = 10 * 1024 * 1024
_LAST_RL_PRUNE = 0.0


def allow_register(ip: str) -> bool:
    global _LAST_RL_PRUNE
    now = time.monotonic()
    with RATE_LOCK:
        if now - _LAST_RL_PRUNE > REGISTER_WINDOW_SEC:
            stale = [k for k, v in REGISTER_HITS.items() if not v or now - v[-1] > REGISTER_WINDOW_SEC]
            for k in stale:
                del REGISTER_HITS[k]
            _LAST_RL_PRUNE = now
        dq = REGISTER_HITS[ip]
        while dq and now - dq[0] > REGISTER_WINDOW_SEC:
            dq.popleft()
        if len(dq) >= REGISTER_LIMIT:
            return False
        dq.append(now)
        return True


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

    def _bearer_token(self) -> str:
        auth = self.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            return ""
        return auth[7:].strip()

    def _auth_account(self):
        token = self._bearer_token()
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
            client_ip = self.client_address[0] if self.client_address else "unknown"
            if not allow_register(client_ip):
                return self._send_json(429, {"error": "rate_limited"})

            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                return self._send_json(400, {"error": "invalid_content_length"})
            raw = self.rfile.read(min(max(length, 0), 4096)) if length > 0 else b"{}"
            try:
                body = json.loads(raw.decode("utf-8"))
            except Exception:
                return self._send_json(400, {"error": "invalid_json"})

            account = str(body.get("account", "")).strip() or secrets.token_hex(6)
            if not ACCOUNT_RE.match(account):
                return self._send_json(400, {"error": "invalid_account_format"})

            supplied_token = self._bearer_token()
            supplied_hash = hashlib.sha256(supplied_token.encode("utf-8")).hexdigest() if supplied_token else ""

            with TOKENS_LOCK:
                if os.path.exists(TOKENS_FILE):
                    with open(TOKENS_FILE, "r", encoding="utf-8") as f:
                        tokens = json.load(f)
                else:
                    tokens = {}

                if os.path.exists(TOKENS_FILE) and os.path.getsize(TOKENS_FILE) > MAX_TOKENS_FILE_BYTES:
                    return self._send_json(507, {"error": "token_store_full"})

                if account in tokens.values():
                    # Prevent account takeover: only allow issuing a new token if caller proves ownership
                    if not supplied_hash or tokens.get(supplied_hash) != account:
                        return self._send_json(409, {"error": "account_exists"})

                token = "klv_" + secrets.token_urlsafe(32)
                token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
                tokens[token_hash] = account
                save_tokens_locked(tokens)

            return self._send_json(201, {"account": account, "token": token})

        return self._send_json(404, {"error": "unknown_route"})

    def do_PUT(self):
        if self.path == "/v1/sync":
            account = self._auth_account()
            if not account:
                return self._send_json(401, {"error": "unauthorized"})
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                return self._send_json(400, {"error": "invalid_content_length"})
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
            tmp = f"{p}.{os.getpid()}.{threading.get_ident()}.tmp"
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


if __name__ == "__main__":
    ensure_storage()
    srv = ThreadingHTTPServer(("0.0.0.0", PORT), SyncHandler)
    print(f"Klever sync server listening on :{PORT}")
    srv.serve_forever()
