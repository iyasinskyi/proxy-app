import { gunzipSync, inflateSync, brotliDecompressSync } from 'zlib';

/**
 * Decompresses buffer using the algorithm specified by the `Content-Encoding`
 * header value.
 *
 * @param buffer - Compressed (or raw) response body.
 * @param contentEncoding - Value of the upstream `Content-Encoding` header
 * (`gzip`, `deflate`, `br`, or `identity`). When `undefined` the buffer is
 * returned as-is.
 *
 * @returns The decompressed buffer, or the original buffer when no encoding
 * is recognized.
 */
export function decompress(
  buffer: Buffer,
  contentEncoding: string | undefined,
): Buffer {
  if (!contentEncoding) {
    return buffer;
  }

  const encoding = contentEncoding.trim().toLowerCase();

  switch (encoding) {
    case 'gzip':
      return gunzipSync(buffer);
    case 'deflate':
      return inflateSync(buffer);
    case 'br':
      return brotliDecompressSync(buffer);
    case 'identity':
      return buffer;
    default:
      return buffer;
  }
}
