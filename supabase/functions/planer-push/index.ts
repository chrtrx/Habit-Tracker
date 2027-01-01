// Push-Mitteilungen des Planers. Jede Minute angestoßen, sobald etwas fällig ist (pg_cron).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handle } from './versand.js';

const cors = {
  'Access-Control-Allow-Origin': 'https://chrtrx.github.io',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const HOME = Deno.env.get('SUPABASE_URL')!;
const sb = createClient(HOME, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const table = () => sb.from('planer_push');
// deno-lint-ignore no-explicit-any
const ok = ({ data, error, count }: any) => { if (error) throw error; return { data, count }; };
const db = {
  key: async () => ok(await sb.from('planer_push_schluessel').select('jwk,pub').eq('id', 1).maybeSingle()).data,
  setKey: async (k: { jwk: unknown; pub: string }) => { ok(await sb.from('planer_push_schluessel').upsert({ id: 1, ...k }, { onConflict: 'id', ignoreDuplicates: true })); },
  has: async (id: string) => !!ok(await table().select('id').eq('id', id).maybeSingle()).data,
  put: async (id: string, endpoint: string, queue: unknown[]) => { ok(await sb.rpc('planer_push_put', { p_id: id, p_endpoint: endpoint, p_queue: queue })); },
  del: async (id: string, endpoint?: string) => { let q = table().delete().eq('id', id); if (endpoint) q = q.eq('endpoint', endpoint); ok(await q); },
  claim: async () => ok(await sb.rpc('planer_push_claim')).data ?? [],
  tidy: async () => { ok(await table().delete().lt('updated_at', new Date(Date.now() - 30 * 864e5).toISOString())); },
  // Morgens auf neue Werte achten, siehe wach.js
  geheim: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  wachHolen: async () => ok(await sb.rpc('planer_push_wach_claim')).data ?? [],
  wachSetze: async (id: string, x: Record<string, unknown>) => { ok(await sb.from('planer_push_wach').update(x).eq('id', id)); },
  wachPut: async (id: string, x: Record<string, unknown>) => { ok(await sb.from('planer_push_wach').upsert({ id, ...x }, { onConflict: 'id' })); },
  wachWeg: async (id: string) => { ok(await sb.from('planer_push_wach').delete().eq('id', id)); },
  count: async () => ok(await table().select('id', { count: 'exact', head: true })).count ?? 0,
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return Response.json({ error: 'method' }, { status: 405, headers: cors });
  try {
    const { status, body } = await handle(await req.json().catch(() => null), db, HOME);
    return Response.json(body, { status, headers: cors });
  } catch { return Response.json({ error: 'server' }, { status: 500, headers: cors }); }
});
