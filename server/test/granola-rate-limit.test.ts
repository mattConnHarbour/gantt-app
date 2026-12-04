import { test } from 'node:test';
import assert from 'node:assert/strict';
import { granolaGet } from '../src/services/granola-api.js';

test('Granola requests back off and retry a rate limit', async () => {
  const original = globalThis.fetch; let attempts = 0;
  globalThis.fetch = (async () => { attempts++; return attempts === 1 ? new Response('', { status: 429, headers: { 'retry-after': '0.01' } }) : Response.json({ notes: [] }); }) as typeof fetch;
  try {
    const response = await granolaGet('https://public-api.granola.ai/v1/notes', 'test-token', Date.now() + 5000);
    assert.equal(response.status, 200); assert.equal(attempts, 2);
  } finally { globalThis.fetch = original; }
});
