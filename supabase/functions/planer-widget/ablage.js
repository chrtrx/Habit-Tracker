// Ablage für das Widget. Der Server kennt weder Schlüssel noch Inhalt.
// Schreiben und löschen darf nur, wer das Schreib-Token hat. Die Lese-ID ist dessen SHA-256,
// aus der ID im Widget-Skript lässt sich das Token also nicht ableiten.
const HEX64 = /^[0-9a-f]{64}$/, DATA = /^(?:[0-9a-f]{2}){29,20000}$/, MAX = 500;
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
const bad = { status: 400, body: { error: 'input' } };

export async function handle(q, db) {
  if (!q || typeof q !== 'object') return bad;
  if (q.op === 'get') {
    if (typeof q.id !== 'string' || !HEX64.test(q.id)) return bad;
    const row = await db.get(q.id);
    return row ? { status: 200, body: { data: row.data } } : { status: 404, body: { error: 'none' } };
  }
  if (typeof q.token !== 'string' || !HEX64.test(q.token)) return bad;
  const id = await sha(q.token);
  if (q.op === 'del') { await db.del(id); return { status: 200, body: { ok: true } }; }
  if (q.op !== 'put' || typeof q.data !== 'string' || !DATA.test(q.data)) return bad;
  if (!await db.get(id)) {
    await db.tidy(); // seit 90 Tagen nicht mehr benutzt
    if (await db.count() >= MAX) return { status: 507, body: { error: 'full' } };
  }
  await db.put(id, q.data);
  return { status: 200, body: { ok: true } };
}
