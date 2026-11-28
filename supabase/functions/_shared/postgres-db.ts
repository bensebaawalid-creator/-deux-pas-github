// Adaptateur Db au-dessus de postgres.js (Deno : npm:postgres, Node : postgres).
import type { AppFn, Db } from "./api-handler.ts";

// Sous-ensemble de l'API postgres.js utilisé ici.
export interface SqlLike {
  unsafe(query: string, params?: unknown[]): Promise<ArrayLike<Record<string, unknown>>>;
}

const FN_RE = /^[a-z_]+$/;

// postgres.js déduit le type de chaque paramètre depuis la signature SQL et le
// sérialise lui-même (jsonb, text[], booléens…) : on transmet les valeurs brutes.
function toParam(v: unknown): unknown {
  return v === undefined ? null : v;
}

export function createPostgresDb(sql: SqlLike): Db {
  const placeholders = (n: number) => Array.from({ length: n }, (_, i) => `$${i + 1}`).join(", ");
  return {
    async call<T>(fn: AppFn, args: unknown[]): Promise<T> {
      if (!FN_RE.test(fn)) throw new Error("invalid fn");
      const rows = await sql.unsafe(`select app.${fn}(${placeholders(args.length)}) as r`, args.map(toParam));
      return rows[0]?.r as T;
    },
    async rows<T>(fn: AppFn, args: unknown[]): Promise<T[]> {
      if (!FN_RE.test(fn)) throw new Error("invalid fn");
      const rows = await sql.unsafe(`select * from app.${fn}(${placeholders(args.length)})`, args.map(toParam));
      return Array.from(rows) as T[];
    },
  };
}
