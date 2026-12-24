// Ablage fürs Schmierblatt. Der Server kennt weder Schlüssel noch Inhalt, gespeichert wird nur der Fingerabdruck des Tokens.
// Lesen und schreiben darf nur, wer das Token hat. Jede Fassung hat eine Nummer: Wer eine alte
// Fassung ersetzen will, bekommt stattdessen die neue zurück und führt erst zusammen.
const HEX64 = /^[0-9a-f]{64}$/, DATA = /^[A-Za-z0-9+/]+={0,2}$/, MAX = 40;
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
const say = (status, body) => ({ status, body });

export async function handle(q, db) {
  if (!q || typeof q !== 'object' || typeof q.token !== 'string' || !HEX64.test(q.token)) return say(400, { error: 'input' });
  const id = await sha(q.token);
  if (q.op === 'del') { await db.del(id); return say(200, { ok: true }); }
  if (!Number.isInteger(q.rev) || q.rev < 0 || q.rev > 2e9) return say(400, { error: 'input' });
  if (q.op === 'get') {
    const rev = await db.rev(id);
    if (!rev) return say(404, { error: 'none' });
    return rev === q.rev ? say(200, { rev }) : say(200, await db.get(id) || { rev });
  }
  if (q.op !== 'put' || typeof q.data !== 'string') return say(400, { error: 'input' });
  if (q.data.length > 1499990) return say(413, { error: 'size' });
  if (q.data.length < 40 || !DATA.test(q.data)) return say(400, { error: 'input' });
  if (q.rev === 0) {
    if (!await db.rev(id)) {
      await db.tidy(); // seit über einem Jahr nicht mehr geändert
      if (await db.count() >= MAX) return say(507, { error: 'full' });
      if (await db.add(id, q.data)) return say(200, { rev: 1 });
    }
  } else if (await db.swap(id, q.rev, q.data)) return say(200, { rev: q.rev + 1 });
  const now = await db.get(id);
  return now ? say(409, now) : say(404, { error: 'none' });
}
