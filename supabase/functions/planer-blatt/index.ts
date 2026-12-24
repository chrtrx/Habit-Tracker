// Verschlüsseltes Schmierblatt zwischen den eigenen Geräten. Protokolliert nichts.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handle } from './ablage.js';

const cors = {
  'Access-Control-Allow-Origin': 'https://chrtrx.github.io',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const table = () => sb.from('planer_blatt');
const ok = <T>({ data, error, count }: { data: T; error: unknown; count?: number | null }) => { if (error) throw error; return { data, count }; };
const now = () => new Date().toISOString();
const db = {
  rev: async (id: string) => ok(await table().select('rev').eq('id', id).maybeSingle()).data?.rev ?? 0,
  get: async (id: string) => ok(await table().select('data, rev').eq('id', id).maybeSingle()).data,
  add: async (id: string, data: string) => {
    const { error } = await table().insert({ id, data, rev: 1, updated_at: now() });
    if (error && error.code !== '23505') throw error; // 23505: ein anderes Gerät war schneller
    return !error;
  },
  // Ersetzt nur genau die Fassung, die das Gerät kennt
  swap: async (id: string, rev: number, data: string) => (ok(await table().update({ data, rev: rev + 1, updated_at: now() }).eq('id', id).eq('rev', rev).select('rev')).data ?? []).length === 1,
  del: async (id: string) => { ok(await table().delete().eq('id', id)); },
  tidy: async () => { ok(await table().delete().lt('updated_at', new Date(Date.now() - 400 * 864e5).toISOString())); },
  count: async () => ok(await table().select('id', { count: 'exact', head: true })).count ?? 0,
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return Response.json({ error: 'method' }, { status: 405, headers: cors });
  try {
    const { status, body } = await handle(await req.json().catch(() => null), db);
    return Response.json(body, { status, headers: cors });
  } catch { return Response.json({ error: 'server' }, { status: 500, headers: cors }); }
});
