// Distribution adapter only. Preserve Alpha 1's proven native implementation.
import { fileURLToPath } from 'node:url';
import { apply as originalApply } from './index.mjs';
export { name, inject } from './index.mjs';

export function apply(ctx, config) {
  const packed = new URL('./knowledge/', import.meta.url);
  // A packed installation never falls back to an unrelated directory.
  return originalApply(ctx, {...config, knowledgeRoot: config?.knowledgeRoot ?? fileURLToPath(packed)});
}
