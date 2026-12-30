import { execSync } from 'node:child_process';
import { writeFileSync, readFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Compile Lua source to real Lua 5.1 bytecode using luac5.1.
 * Uses `-s` to strip debug info (no line numbers, no local variable names).
 *
 * Requires luac5.1 on PATH. On Termux: `pkg install lua51`.
 */
export function compileToBytecode(source: string): Uint8Array {
  const inPath = join(tmpdir(), `tsf_in_${process.pid}_${Date.now()}.lua`);
  const outPath = join(tmpdir(), `tsf_out_${process.pid}_${Date.now()}.luac`);
  try {
    writeFileSync(inPath, source, 'utf8');
    execSync(`luac5.1 -s -o "${outPath}" "${inPath}"`, { stdio: 'pipe' });
    const bytes = readFileSync(outPath);
    return new Uint8Array(bytes);
  } catch (err: any) {
    if (err.code === 'ENOENT' || String(err.message).includes('not found')) {
      throw new Error(
        'luac5.1 not found. Install it with: pkg install lua51 (Termux) or apt install lua5.1 (Debian)'
      );
    }
    throw new Error(`luac5.1 failed: ${err.message}`);
  } finally {
    try { unlinkSync(inPath); } catch { /* ignore */ }
    try { unlinkSync(outPath); } catch { /* ignore */ }
  }
}

export function checkLuacAvailable(): boolean {
  try {
    execSync('luac5.1 -v', { stdio: 'pipe' });
    return true;
  } catch {
    try {
      execSync('luac -v', { stdio: 'pipe' });
      return true;
    } catch {
      return false;
    }
  }
}
