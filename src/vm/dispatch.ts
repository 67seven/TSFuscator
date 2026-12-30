import type { VOpcode, VMContext } from './vopcode.js';

/**
 * Build a binary-search dispatch tree over the shuffled vopcode list.
 *
 * Instead of a linear `if x==0 ... elseif x==1 ... elseif x==2 ...`,
 * emit a tree: `if x <= mid then <left> else <right> end` where left
 * contains the lower-indexed vopcodes and right the higher.
 *
 * Runtime: O(log N) dispatch instead of O(N). Textual: a deeply nested
 * if-else structure that's hard to read linearly.
 */
export function buildDispatchTree(ctx: VMContext): string {
  const ops = ctx.VOpcodeList;
  if (ops.length === 0) return '';

  const indices = ops.map((_, i) => i);
  return buildTree(ctx, indices, 'I[1]');
}

function buildTree(ctx: VMContext, indices: number[], enumExpr: string): string {
  if (indices.length === 1) {
    const vop = ctx.VOpcodeList[indices[0]];
    return vop.GetObfuscated(ctx);
  }

  if (indices.length === 2) {
    const [a, b] = indices;
    const vopA = ctx.VOpcodeList[a];
    const vopB = ctx.VOpcodeList[b];
    return `if ${enumExpr}==${a} then ${vopA.GetObfuscated(ctx)} else ${vopB.GetObfuscated(ctx)} end`;
  }

  const mid = Math.floor(indices.length / 2);
  const left = indices.slice(0, mid);
  const right = indices.slice(mid);
  const pivot = Math.max(...left);

  const leftCode = buildTree(ctx, left, enumExpr);
  const rightCode = buildTree(ctx, right, enumExpr);
  return `if ${enumExpr}<=${pivot} then ${leftCode} else ${rightCode} end`;
}
