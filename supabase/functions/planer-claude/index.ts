// Verbindung für Claude (MCP). Ohne JWT-Prüfung, weil Claude keinen Schlüssel mitschickt: Der persönliche Link ist der Zugang.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { handle } from './verbindung.js';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const db = {
  get: async (id: string) => {
    const { data, error } = await sb.from('planer_widget').select('data').eq('id', id).maybeSingle();
    if (error) throw error;
    return data;
  },
};

Deno.serve((req: Request) => handle(req, db).catch(() => new Response(null, { status: 500 })));
