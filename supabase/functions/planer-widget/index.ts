// Verschlüsselter Tagesauszug vom Planer zum Widget. Protokolliert nichts.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handle } from './ablage.js';

const cors = {
  'Access-Control-Allow-Origin': 'https://chrtrx.github.io',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};
const table = () => sb.from('planer_widget');
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const ok = <T>({ data, error, count }: { data: T; error: unknown; count?: number | null }) => { if (error) throw error; return { data, count }; };
const db = {
  get: async (id: string) => ok(await table().select('data').eq('id', id).maybeSingle()).data,
  put: async (id: string, data: string) => { ok(await table().upsert({ id, data, updated_at: new Date().toISOString() })); },
  del: async (id: string) => { ok(await table().delete().eq('id', id)); },
  tidy: async () => { ok(await table().delete().lt('updated_at', new Date(Date.now() - 90 * 864e5).toISOString())); },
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
