#!/usr/bin/env python3
"""
KLVDIFF1 Binary Delta Patch Generator (Python stdlib only).
Format:
  Header (88 bytes, uncompressed):
    magic:        8s  ("KLVDIFF1")
    base_size:    <Q  (uint64 LE)
    target_size:  <Q  (uint64 LE)
    base_sha256:  32s
    target_sha256:32s
  Payload (GZip-compressed stream of opcodes):
    0x01 COPY:    <Q offset, <I length
    0x02 DIFF:    <Q offset, <I length, bytes[length] (delta mod 256)
    0x03 INSERT:  <I length, bytes[length]
    0x00 EOF
"""
import gzip
import hashlib
import io
import struct
import sys
from pathlib import Path

MAGIC = b"KLVDIFF1"
OP_EOF = 0x00
OP_COPY = 0x01
OP_DIFF = 0x02
OP_INSERT = 0x03
BLOCK = 64


def make_delta(base_path: Path, target_path: Path, out_path: Path, block_size: int = BLOCK) -> dict:
    base = base_path.read_bytes()
    target = target_path.read_bytes()
    base_len = len(base)
    target_len = len(target)
    base_sha = hashlib.sha256(base).digest()
    target_sha = hashlib.sha256(target).digest()

    # Build chunk index (first occurrence per block_size chunk)
    index: dict[bytes, int] = {}
    for pos in range(0, base_len - block_size + 1, block_size):
        chunk = base[pos:pos + block_size]
        if chunk not in index:
            index[chunk] = pos

    payload = io.BytesIO()
    insert_buf = bytearray()

    def flush_insert():
        if insert_buf:
            payload.write(struct.pack("<BI", OP_INSERT, len(insert_buf)))
            payload.write(insert_buf)
            insert_buf.clear()

    i = 0
    while i < target_len:
        if i + block_size <= target_len:
            cand = target[i:i + block_size]
            match_off = index.get(cand)
            if match_off is not None:
                flush_insert()
                # Extend forward greedily
                mlen = block_size
                while (i + mlen < target_len and
                       match_off + mlen < base_len and
                       target[i + mlen] == base[match_off + mlen]):
                    mlen += 1
                payload.write(struct.pack("<BQI", OP_COPY, match_off, mlen))
                i += mlen
                continue
        insert_buf.append(target[i])
        i += 1
    flush_insert()
    payload.write(struct.pack("<B", OP_EOF))

    compressed = gzip.compress(payload.getvalue(), compresslevel=6)
    with out_path.open("wb") as f:
        f.write(MAGIC)
        f.write(struct.pack("<QQ", base_len, target_len))
        f.write(base_sha)
        f.write(target_sha)
        f.write(compressed)

    return {
        "base_size": base_len,
        "target_size": target_len,
        "patch_size": out_path.stat().st_size,
        "ratio": out_path.stat().st_size / max(1, target_len),
    }


def apply_delta(base_path: Path, patch_path: Path, out_path: Path) -> None:
    base = base_path.read_bytes()
    data = patch_path.read_bytes()
    assert data[:8] == MAGIC, "Bad magic"
    base_size, target_size = struct.unpack("<QQ", data[8:24])
    base_sha = data[24:56]
    target_sha = data[56:88]
    assert len(base) == base_size, "Base size mismatch"
    assert hashlib.sha256(base).digest() == base_sha, "Base SHA-256 mismatch"

    raw = gzip.decompress(data[88:])
    buf = io.BytesIO(raw)
    out = bytearray()
    while True:
        b = buf.read(1)
        if not b or b[0] == OP_EOF:
            break
        op = b[0]
        if op == OP_COPY:
            off, length = struct.unpack("<QI", buf.read(12))
            out.extend(base[off:off + length])
        elif op == OP_DIFF:
            off, length = struct.unpack("<QI", buf.read(12))
            deltas = buf.read(length)
            out.extend((base[off + j] + deltas[j]) & 0xFF for j in range(length))
        elif op == OP_INSERT:
            (length,) = struct.unpack("<I", buf.read(4))
            out.extend(buf.read(length))
        else:
            raise ValueError(f"Unknown opcode: {op:#x}")

    assert len(out) == target_size, "Target size mismatch"
    assert hashlib.sha256(out).digest() == target_sha, "Target SHA-256 mismatch"
    out_path.write_bytes(out)


def main() -> int:
    if len(sys.argv) != 4:
        print("Usage: python3 tools/make_delta.py <base.exe> <target.exe> <out.bin>", file=sys.stderr)
        return 2
    info = make_delta(Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]))
    print(f"OK: {sys.argv[3]} ({info['patch_size']:,} B, {info['ratio']*100:.1f}% of target)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
