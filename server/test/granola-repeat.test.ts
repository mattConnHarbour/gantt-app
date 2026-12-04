import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.GANTT_DATA_DIR = await mkdtemp(join(tmpdir(), 'gandalf-granola-repeat-'));
Object.assign(process.env, { OPENAI_API_KEY: 'test', SLACK_BOT_TOKEN: 'test', GRANOLA_API_KEY: 'test', GANDALF_SEARCH_OWNER: 'UOWNER' });
const { handleMention } = await import('../src/services/gandalf.js');
test('repeated Granola queries are bounded within one request', async () => {
  const original = globalThis.fetch; let modelCalls = 0, granolaCalls = 0; const posts: string[] = [];
  const answer = (v: unknown) => Response.json({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify(v) }] }] });
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.includes('conversations.history')) return Response.json({ ok: true, messages: [] });
    if (u.includes('chat.postMessage')) { posts.push(JSON.parse(String(init?.body)).markdown_text); return Response.json({ ok: true }); }
    if (u.includes('public-api.granola.ai')) { granolaCalls++; return Response.json({ notes: [], hasMore: false }); }
    if (u.includes('openai.com')) {
      const body = JSON.parse(String(init?.body));
      if (body.text.format.name === 'reasoning_route') return answer({ tier: 'high' });
      if (body.text.format.name === 'progress_update') return answer({ message: 'Checking notes.' });
      modelCalls++;
      if (modelCalls <= 7) return answer({ action: 'search', granolaQuery: 'Acme', slackQuery: null, pylonQuery: null, orbitQuery: null, orbitPath: null, demosQuery: null, tasks: [] });
      assert.match(JSON.parse(body.input).searchResults.granola.error, /repeat limit/);
      return answer({ action: 'reply', reply: 'Search was bounded.', tasks: [] });
    }
    throw new Error('Unexpected request');
  }) as typeof fetch;
  try {
    await handleMention('EvRepeat', { type: 'message', channel_type: 'im', channel: 'D1', user: 'UOWNER', ts: '1794931600.000001', text: 'Search Granola for Acme' });
    assert.equal(granolaCalls, 6); assert.equal(posts.at(-1), 'Search was bounded.');
  } finally { globalThis.fetch = original; await rm(process.env.GANTT_DATA_DIR!, { recursive: true, force: true }); }
});
