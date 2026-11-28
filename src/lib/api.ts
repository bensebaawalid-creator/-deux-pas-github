// Accès réseau : lectures publiques (RPC PostgREST, clé publique) et écritures
// anonymes (fonction Edge « api »). Aucune donnée personnelle n'est envoyée ailleurs.
import type { CategoryCode, NeedStatus, ErrorCode } from "../../supabase/functions/_shared/domain.ts";
import { config, isConfigured } from "./config.ts";

export class AppError extends Error {
  code: ErrorCode | "network" | "not_configured";
  status: number;
  constructor(code: ErrorCode | "network" | "not_configured", status = 0) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export interface PublicNeed {
  need_id: string;
  report_id: string;
  category: CategoryCode;
  status: NeedStatus;
  cell_lat: number;
  cell_lng: number;
  precision_m: number;
  city_name: string | null;
  beneficiaries: number | null;
  comment: string | null;
  source: "citizen" | "beneficiary" | "association";
  association_name: string | null;
  needs_verification: boolean;
  verified: boolean;
  created_at: string;
  last_confirmed_at: string;
  expires_at: string;
  confirmations: number;
  confirmed_by_association_at: string | null;
  planned_qty: number;
  delivered_qty: number;
  distance_km: number;
  is_demo: boolean;
}

export interface PublicReportNeed {
  need_id: string;
  category: CategoryCode;
  status: NeedStatus;
  last_confirmed_at: string;
  expires_at: string;
  confirmations: number;
  confirmed_by_association_at: string | null;
  delivered_qty: number;
  planned_qty: number;
}

export interface PublicReport {
  report_id: string;
  cell_lat: number;
  cell_lng: number;
  precision_m: number;
  city_name: string | null;
  beneficiaries: number | null;
  comment: string | null;
  source: PublicNeed["source"];
  association_name: string | null;
  needs_verification: boolean;
  verified: boolean;
  created_at: string;
  is_demo: boolean;
  needs: PublicReportNeed[];
}

export interface PublicStats {
  meals_declared: number;
  material_declared: number;
  aids_confirmed: number;
  active_cities: number;
  active_needs: number;
  since: string | null;
  generated_at: string;
}

export interface PublicConfig {
  environment: string;
  help_intent_ttl_hours: number;
  cell_m_consented: number;
  cell_m_anonymous: number;
}

function headers(json = true): Record<string, string> {
  const h: Record<string, string> = { apikey: config.supabaseAnonKey };
  // Ancienne clé « anon » (JWT) : également transmise en Authorization.
  if (config.supabaseAnonKey.startsWith("eyJ")) h.Authorization = `Bearer ${config.supabaseAnonKey}`;
  if (json) h["Content-Type"] = "application/json";
  return h;
}

async function parse<T>(res: Response): Promise<T> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* corps vide */
  }
  if (!res.ok) {
    const b = body as { error?: string; message?: string } | null;
    const code = (b?.error ?? b?.message ?? "server_error") as ErrorCode;
    throw new AppError(code, res.status);
  }
  return body as T;
}

async function send(url: string, init: RequestInit): Promise<Response> {
  if (!isConfigured) throw new AppError("not_configured");
  try {
    return await fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(15000) });
  } catch (e) {
    if ((e as Error).name === "AbortError" && init.signal?.aborted) throw e;
    throw new AppError("network");
  }
}

/** Appel d'une fonction RPC publique. */
export async function rpc<T>(fn: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const res = await send(`${config.supabaseUrl}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(args),
    signal,
  });
  return parse<T>(res);
}

/** Appel de la fonction Edge (écritures anonymes). */
export async function api<T>(path: string, body: Record<string, unknown> | FormData): Promise<T> {
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  const res = await send(`${config.apiUrl}${path}`, {
    method: "POST",
    headers: isForm ? headers(false) : headers(),
    body: isForm ? body : JSON.stringify(body),
  });
  return parse<T>(res);
}

export const publicApi = {
  needs: (lat: number, lng: number, radiusKm: number, categories: string[] | null, signal?: AbortSignal) =>
    rpc<PublicNeed[]>("public_needs", { p_lat: lat, p_lng: lng, p_radius_km: radiusKm, p_categories: categories, p_limit: 300 }, signal),
  report: (id: string) => rpc<PublicReport | null>("public_report", { p_report: id }),
  stats: () => rpc<PublicStats>("public_stats", {}),
  config: () => rpc<PublicConfig>("public_config", {}),
};
