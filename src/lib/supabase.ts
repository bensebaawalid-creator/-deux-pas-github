// Client Supabase (authentification des associations et de l'équipe uniquement).
// Chargé à la demande : le parcours citoyen n'en a pas besoin.
import type { SupabaseClient } from "@supabase/supabase-js";
import { config, isConfigured } from "./config.ts";

let client: Promise<SupabaseClient> | null = null;

export function getSupabase(): Promise<SupabaseClient> {
  if (!isConfigured) return Promise.reject(new Error("not_configured"));
  client ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "adp-auth" },
    }),
  );
  return client;
}

/** Appel RPC authentifié ; renvoie le code d'erreur métier en cas d'échec. */
export async function authedRpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const sb = await getSupabase();
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(error.message || "server_error");
  return data as T;
}

export async function signedPhotoUrl(path: string): Promise<string | null> {
  const sb = await getSupabase();
  const { data } = await sb.storage.from("report-photos").createSignedUrl(path, 300);
  return data?.signedUrl ?? null;
}
