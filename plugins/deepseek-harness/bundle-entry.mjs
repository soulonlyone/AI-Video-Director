// Distribution adapter for Alpha 2.1. The legacy overlay/index stays frozen.
import { fileURLToPath } from 'node:url';
import { apply as originalApply } from './alpha21-entry.mjs';
export { name, inject } from './alpha21-entry.mjs';

export function apply(ctx, config) {
  const packed = new URL('./knowledge/', import.meta.url);
  // A packed installation never falls back to an unrelated directory.
  return originalApply(ctx, {...config, knowledgeRoot: config?.knowledgeRoot ?? fileURLToPath(packed)});
}
