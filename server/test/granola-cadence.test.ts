import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.GANTT_DATA_DIR = await mkdtemp(join(tmpdir(), 'gandalf-granola-cadence-'));
Object.assign(process.env, { GANDALF_SEARCH_OWNER: 'UOWNER', GANDALF_PROACTIVE_DM_CHANNEL: 'DOWNER', SLACK_TEAM_ID: 'T1', SLACK_SEARCH_TOKEN: 'test-user', SLACK_BOT_TOKEN: 'test-bot', GRANOLA_API_KEY: 'test-notes' });
const { createProactiveWatcher } = await import('../src/services/proactive.js');
const storage = await import('../src/services/storage.js');

test('prioritizes Granola with pagination and scans Slack less often', async () => {
  let time = Date.parse('2026-11-19T16:00:00Z'); let listCalls = 0, detailCalls = 0, slackCalls = 0;
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith('/auth.test')) return Response.json({ ok: true, user_id: 'UOWNER', team_id: 'T1' });
    if (u.pathname.endsWith('/conversations.history')) return Response.json({ ok: true, messages: [{ user: 'UOWNER' }] });
    if (u.pathname.endsWith('/search.messages')) { slackCalls++; return Response.json({ ok: true, messages: { matches: [], total: 0 } }); }
    if (u.hostname === 'public-api.granola.ai' && u.pathname.endsWith('/notes')) {
      listCalls++; const page = u.searchParams.has('cursor') ? [4, 5, 6] : [1, 2, 3];
      return Response.json({ notes: page.map(n => ({ id: `n${n}`, title: `Note ${n}`, updated_at: '2026-11-19' })), hasMore: page[0] === 1, ...(page[0] === 1 ? { cursor: 'next' } : {}) });
    }
    if (u.hostname === 'public-api.granola.ai') { detailCalls++; const id = u.pathname.split('/').at(-1); return Response.json({ id, title: id, summary_text: `Summary ${id}`, updated_at: '2026-11-19' }); }
    throw new Error(`Unexpected request: ${u.hostname}${u.pathname}`);
  }) as typeof fetch;
  try {
    await storage.createTicket({ id: 'custom-cadence', title: 'Task', customer: 'Acme', startDate: '2026-11-19', endDate: '2026-11-20' });
    const watcher = createProactiveWatcher({ now: () => time });
    await watcher.tick(); assert.equal(listCalls, 2); assert.equal(detailCalls, 6); assert.equal(slackCalls, 1);
    time += 60000; await watcher.tick(); assert.equal(listCalls, 4); assert.equal(detailCalls, 6); assert.equal(slackCalls, 1);
    time += 240000; await watcher.tick(); assert.equal(listCalls, 6); assert.equal(slackCalls, 2);
    watcher.stop();
  } finally { globalThis.fetch = original; await rm(process.env.GANTT_DATA_DIR!, { recursive: true, force: true }); }
});
