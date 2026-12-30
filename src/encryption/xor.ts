export function xorBytes(data: number[], key: number[]): number[] {
  const out = new Array<number>(data.length);
  for (let i = 0; i < data.length; i++) out[i] = data[i] ^ key[i % key.length];
  return out;
}

export function payloadToString(bytes: number[]): string {
  return bytes.map(b => '\\' + b.toString().padStart(3, '0')).join('');
}

export function keyToLuaTable(key: number[]): string {
  return '{' + key.join(',') + '}';
}
