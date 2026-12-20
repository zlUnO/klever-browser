using System.Buffers.Binary;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;

namespace Klever;

static class DeltaPatcher
{
    static readonly byte[] Magic = Encoding.ASCII.GetBytes("KLVDIFF1");
    const int HeaderSize = 8 + 8 + 8 + 32 + 32; // 88 bytes

    const byte OpEof = 0x00;
    const byte OpCopy = 0x01;
    const byte OpDiff = 0x02;
    const byte OpInsert = 0x03;

    public sealed record Result(bool Ok, string Message);

    public static Result ApplyPatch(string baseExePath, string patchPath, string outputExePath)
    {
        if (!File.Exists(baseExePath)) return new(false, "Base executable not found.");
        if (!File.Exists(patchPath)) return new(false, "Delta patch file not found.");

        string tmpOut = outputExePath + ".tmp." + Guid.NewGuid().ToString("N")[..8];
        try
        {
            byte[] baseBytes = File.ReadAllBytes(baseExePath);
            using var patchStream = new FileStream(patchPath, FileMode.Open, FileAccess.Read, FileShare.Read);
            if (patchStream.Length < HeaderSize)
                return new(false, "Delta patch is too short / corrupted.");

            Span<byte> header = stackalloc byte[HeaderSize];
            patchStream.ReadExactly(header);

            if (!header[..8].SequenceEqual(Magic))
                return new(false, "Invalid delta patch magic (expected KLVDIFF1).");

            ulong expectedBaseSize = BinaryPrimitives.ReadUInt64LittleEndian(header.Slice(8, 8));
            ulong expectedTargetSize = BinaryPrimitives.ReadUInt64LittleEndian(header.Slice(16, 8));
            ReadOnlySpan<byte> expectedBaseSha = header.Slice(24, 32);
            ReadOnlySpan<byte> expectedTargetSha = header.Slice(56, 32);

            if ((ulong)baseBytes.LongLength != expectedBaseSize)
                return new(false, $"Base size mismatch ({baseBytes.LongLength} != {expectedBaseSize}).");

            byte[] actualBaseSha = SHA256.HashData(baseBytes);
            if (!actualBaseSha.AsSpan().SequenceEqual(expectedBaseSha))
                return new(false, "Base SHA-256 mismatch (running exe does not match patch base).");

            if (expectedTargetSize > 512UL * 1024 * 1024)
                return new(false, "Target size exceeds safety limit (512 MB).");

            using var gz = new GZipStream(patchStream, CompressionMode.Decompress, leaveOpen: false);
            using var outFs = new FileStream(tmpOut, FileMode.Create, FileAccess.Write, FileShare.None);

            ulong written = 0;
            Span<byte> lenBuf8 = stackalloc byte[8];
            Span<byte> lenBuf4 = stackalloc byte[4];
            byte[] scratch = new byte[64 * 1024];

            while (true)
            {
                int op = gz.ReadByte();
                if (op < 0 || op == OpEof) break;

                if (op == OpCopy)
                {
                    gz.ReadExactly(lenBuf8);
                    ulong offset = BinaryPrimitives.ReadUInt64LittleEndian(lenBuf8);
                    gz.ReadExactly(lenBuf4);
                    uint length = BinaryPrimitives.ReadUInt32LittleEndian(lenBuf4);
                    if (offset > (ulong)baseBytes.LongLength || length > (ulong)baseBytes.LongLength - offset)
                        return new(false, "COPY opcode out of base bounds.");
                    if (written + length > expectedTargetSize)
                        return new(false, "COPY opcode exceeds target size.");
                    outFs.Write(baseBytes, checked((int)offset), checked((int)length));
                    written += length;
                }
                else if (op == OpDiff)
                {
                    gz.ReadExactly(lenBuf8);
                    ulong offset = BinaryPrimitives.ReadUInt64LittleEndian(lenBuf8);
                    gz.ReadExactly(lenBuf4);
                    uint length = BinaryPrimitives.ReadUInt32LittleEndian(lenBuf4);
                    if (offset > (ulong)baseBytes.LongLength || length > (ulong)baseBytes.LongLength - offset)
                        return new(false, "DIFF opcode out of base bounds.");
                    if (written + length > expectedTargetSize)
                        return new(false, "DIFF opcode exceeds target size.");

                    uint rem = length;
                    ulong pos = offset;
                    while (rem > 0)
                    {
                        int chunk = (int)Math.Min(rem, (uint)scratch.Length);
                        gz.ReadExactly(scratch.AsSpan(0, chunk));
                        for (int i = 0; i < chunk; i++)
                            scratch[i] = unchecked((byte)(baseBytes[pos + (ulong)i] + scratch[i]));
                        outFs.Write(scratch, 0, chunk);
                        pos += (ulong)chunk;
                        written += (ulong)chunk;
                        rem -= (uint)chunk;
                    }
                }
                else if (op == OpInsert)
                {
                    gz.ReadExactly(lenBuf4);
                    uint length = BinaryPrimitives.ReadUInt32LittleEndian(lenBuf4);
                    if (written + length > expectedTargetSize)
                        return new(false, "INSERT opcode exceeds target size.");

                    uint rem = length;
                    while (rem > 0)
                    {
                        int chunk = (int)Math.Min(rem, (uint)scratch.Length);
                        gz.ReadExactly(scratch.AsSpan(0, chunk));
                        outFs.Write(scratch, 0, chunk);
                        written += (ulong)chunk;
                        rem -= (uint)chunk;
                    }
                }
                else
                {
                    return new(false, $"Unknown KLVDIFF1 opcode: 0x{op:X2}");
                }
            }

            outFs.Flush(true);
            outFs.Close();

            if (written != expectedTargetSize)
                return new(false, $"Target size mismatch ({written} != {expectedTargetSize}).");

            byte[] actualTargetSha;
            using (var checkFs = new FileStream(tmpOut, FileMode.Open, FileAccess.Read, FileShare.Read))
                actualTargetSha = SHA256.HashData(checkFs);

            if (!actualTargetSha.AsSpan().SequenceEqual(expectedTargetSha))
                return new(false, "Target SHA-256 verification failed after patching.");

            File.Move(tmpOut, outputExePath, overwrite: true);
            return new(true, "Delta patch applied and verified (SHA-256 OK).");
        }
        catch (Exception ex)
        {
            return new(false, "Delta patch failed: " + ex.Message);
        }
        finally
        {
            try { if (File.Exists(tmpOut)) File.Delete(tmpOut); } catch { }
        }
    }
}
