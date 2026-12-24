// Kleiner MCP-Server mit einem einzigen, nur lesenden Werkzeug. Der Schlüssel steckt im persönlichen Link
// und wird nirgends gespeichert. Ohne passenden Link antwortet der Server, als gäbe es ihn nicht.
const PATH = /\/planer-claude\/([0-9a-f]{64})([0-9a-f]{64})\/?$/, VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const bytes = h => Uint8Array.from(h.match(/../g), x => parseInt(x, 16));
async function unseal(key, data) {
  const all = bytes(data), k = await crypto.subtle.importKey('raw', bytes(key), 'AES-GCM', false, ['decrypt']);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, k, all.slice(12))));
}
const zeit = { type: ['number', 'null'], description: 'Unix-Zeit in Millisekunden, null = ohne Uhrzeit' };
const obj = (properties, o = {}) => ({ type: 'object', properties, required: Object.keys(properties).filter(k => !o.frei?.includes(k)) }), list = items => ({ type: 'array', items });
export const TOOL = {
  name: 'tagesplan', title: 'Tagesplan',
  description: 'Liest den Tagesplan aus dem Planer: Termine, Aufgaben und Gewohnheiten von heute und morgen, Ziele und das stündliche Wetter. Ändert nichts. „stand“ sagt, wann der Planer zuletzt gesendet hat.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  outputSchema: obj({
    stand: { type: 'number' },
    tage: list(obj({ datum: { type: 'string', description: 'JJJJ-MM-TT' }, eintraege: list(obj({ titel: { type: 'string' }, art: { type: 'string', enum: ['termin', 'aufgabe', 'training'] }, erledigt: { type: 'boolean' }, beginn: zeit, ende: zeit, kalender: { type: 'string' }, farbe: { type: 'string' } }, { frei: ['kalender', 'farbe'] })), gewohnheiten: list(obj({ name: { type: 'string' }, erledigt: { type: 'boolean' } })) })),
    ziele: list(obj({ titel: { type: 'string' }, prozent: { type: 'number' } })),
    wetter: list(obj({ zeit: { type: 'number' }, grad: { type: 'number' }, regen: { type: 'number', description: 'mm in dieser Stunde' }, chance: { type: ['number', 'null'], description: 'Regenwahrscheinlichkeit in Prozent' }, himmel: { type: 'string', description: 'clear, partly-cloudy, cloudy, fog, wind, rain, sleet, snow, hail, thunderstorm' } })),
  }),
  annotations: { title: 'Tagesplan', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
};

const skies = new Map(); // Wetter 30 Minuten merken
async function weather(ort, get) {
  if (!ort || !(Math.abs(ort.lat) <= 90) || !(Math.abs(ort.lon) <= 180)) return [];
  const id = ort.lat + ',' + ort.lon, old = skies.get(id);
  if (old && Date.now() - old.at < 18e5) return old.h;
  try {
    // Ab Mitternacht deutscher Zeit, 48 Stunden
    const tag = new Date().toLocaleDateString('sv', { timeZone: 'Europe/Berlin' }), next = new Date(Date.parse(tag) + 2 * 864e5).toISOString().slice(0, 10);
    const r = await get(`https://api.brightsky.dev/weather?lat=${ort.lat}&lon=${ort.lon}&date=${tag}&last_date=${next}&tz=Europe/Berlin`, { signal: AbortSignal.timeout(6000) });
    // Der Niederschlag gilt für die Stunde vor dem Zeitpunkt, hier steht er bei der Stunde, in der er fällt
    const w = (await r.json()).weather.filter(x => x.temperature != null);
    const h = w.slice(0, -1).map((x, i) => ({ zeit: Date.parse(x.timestamp), grad: Math.round(x.temperature * 10) / 10, regen: w[i + 1].precipitation || 0, chance: w[i + 1].precipitation_probability ?? null, himmel: String(x.icon || 'cloudy').replace(/-(day|night)$/, '') })).slice(0, 48);
    if (skies.size > 50) skies.clear();
    skies.set(id, { at: Date.now(), h });
    return h;
  } catch { return old?.h || []; }
}

export async function handle(req, db, get = fetch) {
  const none = new Response(null, { status: 404 }), m = new URL(req.url).pathname.match(PATH);
  if (!m) return none;
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  const row = await db.get(m[1]);
  let plan;
  try { plan = await unseal(m[2], row.data); } catch { return none; }
  const say = (o, status = 200) => Response.json(o, { status, headers: { 'Cache-Control': 'no-store' } });
  let q;
  try { q = JSON.parse(await req.text()); } catch { return say({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Kein JSON' } }, 400); }
  async function one(x) {
    if (!x || x.jsonrpc !== '2.0' || typeof x.method !== 'string') return x && typeof x === 'object' && ('result' in x || 'error' in x) ? null : { jsonrpc: '2.0', id: x?.id ?? null, error: { code: -32600, message: 'Ungültige Anfrage' } };
    if (x.id === undefined) return null; // Hinweis ohne Antwort
    const good = result => ({ jsonrpc: '2.0', id: x.id, result });
    if (x.method === 'initialize') return good({ protocolVersion: VERSIONS.includes(x.params?.protocolVersion) ? x.params.protocolVersion : VERSIONS[1], capabilities: { tools: {} }, serverInfo: { name: 'planer', title: 'Planer', version: '1.0.0' } });
    if (x.method === 'ping') return good({});
    if (x.method === 'tools/list') return good({ tools: [TOOL] });
    if (x.method === 'tools/call') {
      if (x.params?.name !== TOOL.name) return { jsonrpc: '2.0', id: x.id, error: { code: -32602, message: 'Unbekanntes Werkzeug' } };
      const data = { stand: plan.stand, tage: plan.tage, ziele: plan.ziele, wetter: await weather(plan.ort, get) };
      return good({ content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data });
    }
    return { jsonrpc: '2.0', id: x.id, error: { code: -32601, message: 'Unbekannte Methode' } };
  }
  const many = Array.isArray(q);
  if (many && (!q.length || q.length > 20)) return say({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Ungültige Anfrage' } }, 400);
  const out = (await Promise.all((many ? q : [q]).map(one))).filter(Boolean);
  return out.length ? say(many ? out : out[0]) : new Response(null, { status: 202 });
}
