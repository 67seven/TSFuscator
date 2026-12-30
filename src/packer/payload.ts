import { lzwEncode, lzwDecode } from '../encryption/lzw.js';
import { toBase36, compressedToString } from '../encryption/base36.js';

/**
 * Encode a byte stream into a length-prefixed base36 LZW payload.
 *
 * Format: each LZW code → base36 string → prefixed with its base36 length.
 * Example: code 158 → "4E" → "24E" (prefix "2" = length of "4E")
 */
export function encodePayload(bytes: Uint8Array | number[]): string {
  const arr = Array.from(bytes);
  const codes = lzwEncode(arr);
  return compressedToString(codes);
}

/**
 * Decode — used only for testing and verification.
 * The real decoder runs inside the Lua runtime.
 */
export function decodePayload(encoded: string): number[] {
  const codes: number[] = [];
  let i = 0;
  while (i < encoded.length) {
    const len = parseInt(encoded[i++], 36);
    let s = '';
    for (let j = 0; j < len; j++) s += encoded[i++];
    codes.push(parseInt(s, 36));
  }
  return lzwDecode(codes);
}
