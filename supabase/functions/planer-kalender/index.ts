// Reicht Termine aus dem Apple-Kalender an den Planer weiter, weil iCloud keine
// direkten Anfragen aus dem Browser erlaubt. Speichert und protokolliert nichts.
import { handle } from './kalender.js';

const ORIGIN = 'https://chrtrx.github.io';
const cors = {
  'Access-Control-Allow-Origin': ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return Response.json({ error: 'method' }, { status: 405, headers: cors });
  const { status, body } = await handle(await req.json().catch(() => null));
  return Response.json(body, { status, headers: cors });
});
