import { setTimeout as delay } from 'node:timers/promises';

// Both proactive scans and conversational searches share one limiter per process.
let queue: Promise<void> = Promise.resolve();
let nextStart = 0;
const spacingMs = 300;

async function reserve(deadline: number): Promise<void> {
  const turn = queue.then(async () => {
    const wait = Math.max(0, nextStart - Date.now());
    if (Date.now() + wait >= deadline) throw new Error('Granola request deadline exceeded');
    if (wait) await delay(wait);
    nextStart = Date.now() + spacingMs;
  });
  queue = turn.catch(() => undefined);
  await turn;
}

export async function granolaGet(url: string | URL, token: string, deadline = Date.now() + 30000): Promise<Response> {
  const endpoint = new URL(String(url));
  if (endpoint.protocol !== 'https:' || endpoint.hostname !== 'public-api.granola.ai') throw new Error('Invalid Granola endpoint');
  for (let attempt = 0; attempt < 2; attempt++) {
    await reserve(deadline);
    const response = await fetch(endpoint, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal: AbortSignal.timeout(Math.max(1, Math.min(10000, deadline - Date.now()))) });
    if (response.status !== 429) return response;
    const retryAfter = Number(response.headers.get('retry-after'));
    const backoff = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 10000) : 5000;
    nextStart = Math.max(nextStart, Date.now() + backoff);
    if (attempt === 1 || nextStart >= deadline) return response;
    await response.body?.cancel().catch(() => undefined);
  }
  throw new Error('Granola request unavailable');
}
