import type { Chunk, Constant } from './chunk.js';

/**
 * Serialize a Chunk into a compact byte array.
 *
 * NOTE: this is OUR format, not official Lua 5.1 bytecode.
 * The packer (src/packer/) uses luac5.1 for real 5.1 bytecode —
 * this serializer is for the custom VM path (future).
 *
 * Layout per Chunk:
 *   [header byte: 0xFF marker]
 *   [numParams: 1 byte]
 *   [isVararg: 1 byte]
 *   [maxStack: 1 byte]
 *   [code_len: u32 LE]
 *   [for each instruction: op, a, b, c (each 1 byte), bx_lo, bx_hi (2 bytes, 0 if unused)]
 *   [constants_len: u32 LE]
 *   [for each constant: kind (1 byte), then payload]
 *   [upvals_len: u32 LE]
 *   [for each upval: instack (1 byte), index (1 byte)]
 *   [functions_len: u32 LE]
 *   [for each function: recursive serialize]
 *
 * Only numbers are float64 LE; strings are length-prefixed.
 */
export function serializeChunk(chunk: Chunk): number[] {
  const out: number[] = [];

  const pushU32 = (n: number): void => {
    out.push(n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >> 24) & 0xff);
  };

  const pushU16 = (n: number): void => {
    out.push(n & 0xff, (n >> 8) & 0xff);
  };

  const pushString = (s: string): void => {
    pushU32(s.length);
    for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i) & 0xff);
  };

  const pushFloat64 = (v: number): void => {
    const buf = new ArrayBuffer(8);
    new DataView(buf).setFloat64(0, v, true);
    const bytes = new Uint8Array(buf);
    for (const b of bytes) out.push(b);
  };

  const pushConstant = (k: Constant): void => {
    switch (k.kind) {
      case 'nil':
        out.push(0);
        break;
      case 'bool':
        out.push(1);
        out.push(k.value ? 1 : 0);
        break;
      case 'number':
        out.push(2);
        pushFloat64(k.value);
        break;
      case 'string':
        out.push(3);
        pushString(k.value);
        break;
    }
  };

  const writeChunk = (c: Chunk): void => {
    out.push(0xff); // start marker
    out.push(c.numParams & 0xff);
    out.push(c.isVararg ? 1 : 0);
    out.push(c.maxStack & 0xff);

    pushU32(c.code.length);
    for (const ins of c.code) {
      { const vop = (ins as any).writtenOpcode ?? (ins as any).vOpcode; out.push(vop ? (vop.VIndex & 0xff) : (ins.op & 0xff)); }
      out.push(ins.a & 0xff);
      out.push(ins.b & 0xff);
      out.push(ins.c & 0xff);
      pushU16(ins.bx ?? 0);
    }

    pushU32(c.constants.length);
    for (const k of c.constants) pushConstant(k);

    pushU32(c.upvals.length);
    for (const u of c.upvals) {
      out.push(u.instack ? 1 : 0);
      out.push(u.index & 0xff);
    }

    pushU32(c.functions.length);
    for (const fn of c.functions) writeChunk(fn);
  };

  writeChunk(chunk);
  return out;
}
