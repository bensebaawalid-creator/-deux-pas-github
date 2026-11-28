// Accès au stockage Supabase via son API REST, avec la clé de service (serveur uniquement).
import type { Storage } from "./api-handler.ts";

export function createSupabaseStorage(fetchImpl: typeof fetch, url: string, serviceKey: string, bucket = "report-photos"): Storage {
  const headers = { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey };
  return {
    async upload(path, bytes, contentType) {
      const res = await fetchImpl(`${url}/storage/v1/object/${bucket}/${path}`, {
        method: "POST",
        headers: { ...headers, "Content-Type": contentType, "x-upsert": "false", "Cache-Control": "no-store" },
        body: bytes as unknown as BodyInit,
      });
      if (!res.ok) throw new Error(`storage upload ${res.status}`);
    },
    async remove(paths) {
      if (paths.length === 0) return;
      const res = await fetchImpl(`${url}/storage/v1/object/${bucket}`, {
        method: "DELETE",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ prefixes: paths }),
      });
      if (!res.ok) throw new Error(`storage remove ${res.status}`);
    },
  };
}
