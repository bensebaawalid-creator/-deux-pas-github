// Passerelle de DÉVELOPPEMENT et de TEST uniquement (jamais en production).
// Reproduit le strict nécessaire de Supabase au-dessus d'un PostgreSQL local :
//   POST /rest/v1/rpc/<public_*>   → exécuté avec le rôle anon, comme PostgREST
//   *    /functions/v1/api/*       → vraie fonction Edge « api » (code partagé)
//   POST /functions/v1/cron        → vraie fonction Edge « cron »
// Turnstile : seuls les jetons « dev-bypass-token-* » sont acceptés (clé de site dev-bypass).
// Usage : bash scripts/local-db.sh && node dev/gateway.ts
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
import postgres from "postgres";
import { createApiHandler } from "../supabase/functions/_shared/api-handler.ts";
import { createCronHandler } from "../supabase/functions/_shared/cron-handler.ts";
import { createPostgresDb } from "../supabase/functions/_shared/postgres-db.ts";

const DB_URL = process.env.ADP_DB_URL ?? "postgres://postgres@127.0.0.1:54329/adp";
const PORT = Number(process.env.ADP_GATEWAY_PORT ?? 54321);
const ORIGINS = (process.env.ADP_ALLOWED_ORIGINS ?? "http://localhost:5173,http://localhost:4173,http://127.0.0.1:4173,http://127.0.0.1:5173").split(",");
const PHOTO_DIR = process.env.ADP_PHOTO_DIR ?? "/tmp/adp-photos";

const sql = postgres(DB_URL, { max: 5, prepare: false, onnotice: () => {} });
const db = createPostgresDb(sql);
const storage = {
  async upload(path: string, bytes: Uint8Array) {
    mkdirSync(`${PHOTO_DIR}/${path.split("/")[0]}`, { recursive: true });
    writeFileSync(`${PHOTO_DIR}/${path}`, bytes);
  },
  async remove() {},
};

const fakeFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  if (url.startsWith("https://challenges.cloudflare.com/")) {
    const token = (init?.body as URLSearchParams).get("response") ?? "";
    return Response.json({ success: token.startsWith("dev-bypass-token-") });
  }
  return fetch(input, init);
};

const api = createApiHandler({
  db, storage, fetch: fakeFetch,
  env: { turnstileSecret: "dev", ipHashSecret: "dev-ip-hash-secret-not-for-production", allowedOrigins: ORIGINS },
  log: (m, e) => console.error(m, e ?? ""),
});
const cron = createCronHandler({ db, storage, cronSecret: "dev-cron-secret-0123456789abcdef0123", sendPush: null });

function cors(req: IncomingMessage): Record<string, string> {
  const o = req.headers.origin;
  return o && ORIGINS.includes(o)
    ? { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, GET, OPTIONS", Vary: "Origin" }
    : {};
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks);
}

async function send(res: ServerResponse, r: Response) {
  const headers: Record<string, string> = {};
  r.headers.forEach((v, k) => (headers[k] = v));
  res.writeHead(r.status, headers);
  res.end(Buffer.from(await r.arrayBuffer()));
}

async function rpc(fn: string, args: Record<string, unknown>) {
  if (!/^public_[a-z_]+$/.test(fn)) return { status: 404, body: { code: "PGRST202", message: "not_found" } };
  const [proc] = await sql`select proretset, pg_get_function_result(p.oid) as result from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = ${fn}`;
  if (!proc) return { status: 404, body: { code: "PGRST202", message: "not_found" } };
  const names = Object.keys(args).filter((k) => /^p_[a-z_]+$/.test(k));
  const call = `public.${fn}(${names.map((k, i) => `${k} => $${i + 1}`).join(", ")})`;
  try {
    const rows = await sql.begin(async (tx) => {
      await tx.unsafe(`select set_config('request.jwt.claims', '{"role":"anon"}', true)`);
      await tx.unsafe("set local role anon");
      return tx.unsafe(proc.proretset ? `select * from ${call}` : `select ${call} as r`, names.map((k) => args[k] ?? null) as never[]);
    });
    return { status: 200, body: proc.proretset ? rows : rows[0]?.r ?? null };
  } catch (e) {
    return { status: 400, body: { code: "P0001", message: (e as Error).message } };
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, cors(req));
      return res.end();
    }
    if (url.pathname.startsWith("/rest/v1/rpc/") && req.method === "POST") {
      const raw = await readBody(req);
      const { status, body } = await rpc(url.pathname.slice(13), raw.length ? JSON.parse(raw.toString()) : {});
      res.writeHead(status, { "Content-Type": "application/json", ...cors(req) });
      return res.end(JSON.stringify(body));
    }
    if (url.pathname.startsWith("/functions/v1/")) {
      const body = req.method === "GET" || req.method === "HEAD" ? undefined : await readBody(req);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
      headers.set("x-forwarded-for", req.socket.remoteAddress ?? "127.0.0.1");
      const request = new Request(url, { method: req.method, headers, body: body as BodyInit | undefined });
      return send(res, await (url.pathname.startsWith("/functions/v1/cron") ? cron(request) : api(request)));
    }
    res.writeHead(404).end();
  } catch (e) {
    console.error(e);
    res.writeHead(500).end();
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Passerelle de développement : http://127.0.0.1:${PORT}`));
