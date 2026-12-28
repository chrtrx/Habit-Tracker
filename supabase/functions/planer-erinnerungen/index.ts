// Echte Apple-Erinnerungen für den Planer. Das iPhone spricht CalDAV mit Benutzer und Passwort, der Planer JSON per POST.
// Protokolliert nichts. Anmeldung prüft liste.js selbst, darum läuft die Funktion ohne JWT.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { dav, planer } from './liste.js';

const cors = {
  'Access-Control-Allow-Origin': 'https://chrtrx.github.io',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const K = () => sb.from('planer_erinnerungen_konto'), T = () => sb.from('planer_erinnerungen');
// deno-lint-ignore no-explicit-any
const ok = (r: any) => { if (r.error) throw r.error; return r; };
const vor = (tage: number) => new Date(Date.now() - tage * 864e5).toISOString();
const db = {
  konto: async (id: string) => ok(await K().select('dav_at,planer_at,haken').eq('id', id).maybeSingle()).data,
  neu: async (id: string) => { ok(await K().upsert({ id })); },
  weg: async (id: string) => { ok(await K().delete().eq('id', id)); },
  zahl: async () => ok(await K().select('id', { count: 'exact', head: true })).count ?? 0,
  tidy: async () => { ok(await K().delete().lt('planer_at', vor(365))); ok(await T().delete().eq('gone', true).lt('updated_at', vor(120))); },
  // höchstens alle fünf Minuten festhalten, wann zuletzt jemand da war
  da: async (id: string, feld: string, alt?: string) => { if (!alt || Date.now() - +new Date(alt) > 3e5) ok(await K().update({ [feld]: new Date().toISOString() }).eq('id', id)); },
  haken: async (id: string) => { ok(await K().update({ haken: true }).eq('id', id)); },
  row: async (id: string, name: string) => ok(await T().select('name,ics,rev,gone').eq('konto', id).eq('name', name).maybeSingle()).data,
  rows: async (id: string) => {
    const l = [];
    for (let i = 0; i < 9; i++) { const d = ok(await T().select('name,ics,rev,gone').eq('konto', id).order('name').range(i * 1000, i * 1000 + 999)).data; l.push(...d); if (d.length < 1000) break; }
    return l;
  },
  // Schreibt nur, wenn der Stand noch der erwartete ist. rev vergibt die Datenbank
  put: async (id: string, name: string, ics: string, gone: boolean, rev: number | null) => {
    const r = rev == null ? await T().insert({ konto: id, name, ics, gone }).select('rev') : await T().update({ ics, gone }).eq('konto', id).eq('name', name).eq('rev', rev).select('rev');
    if (r.error?.code === '23505') return 0;
    return ok(r).data?.[0]?.rev ?? 0;
  },
};

Deno.serve(async (req: Request) => {
  const h = req.headers, pfad = new URL(req.url).pathname.replace(/^(\/functions\/v1)?\/planer-erinnerungen/, '') || '/';
  const web = req.method === 'POST' || req.method === 'OPTIONS' && h.has('access-control-request-method');
  if (web && req.method === 'OPTIONS') return new Response(null, { headers: cors });
  try {
    if (web) { const { status, body } = await planer(await req.json().catch(() => null), db); return Response.json(body, { status, headers: cors }); }
    const r = await dav({ method: req.method, base: '/functions/v1/planer-erinnerungen', pfad, auth: h.get('authorization'), depth: h.get('depth'), ifMatch: h.get('if-match'), ifNone: h.get('if-none-match'), body: await req.text() }, db);
    return new Response([204, 304].includes(r.status) ? null : r.body, { status: r.status, headers: r.headers });
  } catch { return web ? Response.json({ error: 'server' }, { status: 500, headers: cors }) : new Response('', { status: 500 }); }
});
