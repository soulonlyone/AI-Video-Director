// Actual DSH standard-managed production contract, same isolated harness.
process.env.AVD_LIVE_PRODUCTION='1';
await import('./live-alpha2.mjs');
