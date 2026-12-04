import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.GANTT_DATA_DIR = await mkdtemp(join(tmpdir(), 'gandalf-granola-baseline-'));
Object.assign(process.env, { GANDALF_SEARCH_OWNER: 'UOWNER', GANDALF_PROACTIVE_DM_CHANNEL: 'DOWNER', SLACK_TEAM_ID: 'T1', SLACK_SEARCH_TOKEN: 'test-user', SLACK_BOT_TOKEN: 'test-bot', GRANOLA_API_KEY: 'test-notes', OPENAI_API_KEY: 'test-key' });
const { createProactiveWatcher } = await import('../src/services/proactive.js');

test('expanded note coverage baselines old notes while preserving genuine changes', async () => {
  const old = { notes: [1, 2, 3].map(n => ({ id: `n${n}`, title: `n${n}`, updated_at: 'v1', summary: `Summary n${n}` })), coverage: 'Up to 3 recently updated notes from the first 20 records updated in the last 7 days; no transcripts.', incomplete: false };
  const state = { evaluatedHashes: { granola: createHash('sha256').update(JSON.stringify(old)).digest('hex') }, evaluatedSnapshots: { granola: old }, lastEvaluatedAt: 0, lastSentAt: 0, recentMessages: [], sentFingerprints: [] };
  await mkdir(process.env.GANTT_DATA_DIR!, { recursive: true });
  await writeFile(join(process.env.GANTT_DATA_DIR!, 'gandalf-proactive.json'), JSON.stringify(state));
  const original = globalThis.fetch; let time = Date.parse('2026-11-19T16:00:00Z'), changed = false, analyses = 0; let input: any;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith('/auth.test')) return Response.json({ ok: true, user_id: 'UOWNER', team_id: 'T1' });
    if (u.pathname.endsWith('/conversations.history')) return Response.json({ ok: true, messages: [{ user: 'UOWNER' }] });
    if (u.hostname === 'public-api.granola.ai' && u.pathname.endsWith('/notes')) return Response.json({ notes: [1,2,3,4,5,6].map(n => ({ id: `n${n}`, title: `n${n}`, updated_at: changed && n === 1 ? 'v2' : 'v1' })), hasMore: false });
    if (u.hostname === 'public-api.granola.ai') { const id = u.pathname.split('/').at(-1); return Response.json({ id, title: id, updated_at: changed && id === 'n1' ? 'v2' : 'v1', summary_text: changed && id === 'n1' ? 'New outcome' : `Summary ${id}` }); }
    if (u.hostname === 'api.openai.com') { analyses++; input = JSON.parse(JSON.parse(String(init?.body)).input); return Response.json({ status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify({ notify: false, message: '' }) }] }] }); }
    throw new Error('Unexpected request');
  }) as typeof fetch;
  try {
    const watcher = createProactiveWatcher({ now: () => time, minAnalysisMs: 0 });
    await watcher.tick(); assert.equal(analyses, 0, 'old notes newly covered by the expanded scan are baseline only');
    const saved = JSON.parse(await readFile(join(process.env.GANTT_DATA_DIR!, 'gandalf-proactive.json'), 'utf8'));
    assert.equal(saved.evaluatedSnapshots.granola.notes.length, 6);
    changed = true; time += 60000; await watcher.tick();
    assert.equal(analyses, 1); assert.equal(input.previousSnapshots.granola.notes[0].summary, 'Summary n1'); assert.equal(input.snapshots.granola.notes[0].summary, 'New outcome');
    watcher.stop();
  } finally { globalThis.fetch = original; await rm(process.env.GANTT_DATA_DIR!, { recursive: true, force: true }); }
});
