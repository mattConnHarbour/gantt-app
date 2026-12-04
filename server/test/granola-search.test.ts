import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchGranola } from '../src/services/search.js';

test('searches meeting summaries across pages and reports unavailable details', async () => {
  const original = globalThis.fetch; process.env.GRANOLA_API_KEY = 'granola-summary-test'; let details = 0;
  globalThis.fetch = (async (url: string | URL | Request) => {
    const u = new URL(String(url));
    if (u.pathname.endsWith('/notes')) return u.searchParams.has('cursor')
      ? Response.json({ notes: [{ id: 'note_c', title: 'Weekly sync', updated_at: '2026-12-02' }], hasMore: false })
      : Response.json({ notes: [{ id: 'note_a', title: 'Team sync', updated_at: '2026-12-02' }, { id: 'note_b', title: 'Follow up', updated_at: '2026-12-02' }], hasMore: true, cursor: 'next' });
    details++;
    if (u.pathname.endsWith('/note_b')) return new Response('', { status: 503 });
    const id = u.pathname.split('/').at(-1);
    return Response.json({ id, title: 'Meeting', summary_text: id === 'note_c' ? 'Acme launch blocker' : 'Other discussion', web_url: `https://example.com/${id}` });
  }) as typeof fetch;
  try {
    const found = await searchGranola('Acme') as any;
    assert.equal(found.scannedNotes, 3); assert.equal(found.matches.length, 1); assert.equal(found.matches[0].id, 'note_c');
    assert.equal(found.failedDetails, 1); assert.equal(found.incomplete, true); assert.match(found.coverage, /Transcripts are not searched/);
    await searchGranola('Acme'); assert.equal(details, 4, 'unchanged successful details are cached; unavailable notes are retried');
  } finally { globalThis.fetch = original; delete process.env.GRANOLA_API_KEY; }
});
