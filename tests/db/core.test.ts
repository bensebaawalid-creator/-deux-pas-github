// Logique métier : signalements, dédoublonnage, indépendance des besoins,
// expirations, aides, jetons anonymes, modération automatique, limitation.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { call, connect, createReport, expectError, freshKey, LYON, PARIS, reset } from "./helpers.ts";

const sql = connect();
afterAll(() => sql.end());
beforeEach(() => reset(sql));

const needOf = async (id: string) => (await sql.unsafe(`select * from app.needs where id = $1`, [id]))[0]!;
const reportOf = async (id: string) => (await sql.unsafe(`select * from app.reports where id = $1`, [id]))[0]!;

describe("création d'un signalement", () => {
  it("seuls la zone et le type sont obligatoires", async () => {
    const r = await createReport(sql, { ...PARIS, categories: ["meal"] });
    expect(r.status).toBe("published");
    expect(r.token).toMatch(/^r_[A-Za-z0-9_-]{32}$/);
    expect(r.need_ids).toHaveLength(1);
  });

  it("refuse une zone hors de France et une catégorie inconnue", async () => {
    await expectError(createReport(sql, { lat: 40.4, lng: -3.7, categories: ["meal"] }), "out_of_area");
    await expectError(createReport(sql, { ...PARIS, categories: ["argent"] }), "invalid_category");
    await expectError(createReport(sql, { ...PARIS, categories: [] }), "invalid_category");
    await expectError(createReport(sql, { ...PARIS }), "invalid_category");
  });

  it("accepte les outre-mer (La Réunion, Guyane)", async () => {
    expect((await createReport(sql, { lat: -20.88, lng: 55.45, categories: ["water"] })).status).toBe("published");
    expect((await createReport(sql, { lat: 4.93, lng: -52.33, categories: ["water"] })).status).toBe("published");
  });

  it("ne stocke jamais la position exacte (maille large sans accord, plus fine avec accord)", async () => {
    const anon = await createReport(sql, { lat: 48.85661, lng: 2.35222, categories: ["meal"] });
    const rep = await reportOf(anon.report_id);
    expect(rep.precision_m).toBe(1500);
    expect(rep.cell_lat).not.toBe(48.85661);
    expect(rep.needs_verification).toBe(true);
    const cols = (await sql.unsafe(`select column_name from information_schema.columns where table_schema='app' and table_name='reports'`)).map((c) => c.column_name);
    expect(cols).not.toContain("lat");
    expect(cols).not.toContain("lng");

    const self = await createReport(sql, { ...LYON, categories: ["meal"], reporter: "beneficiary" });
    const rep2 = await reportOf(self.report_id);
    expect(rep2.precision_m).toBe(500);
    expect(rep2.consent).toBe(true);
    expect(rep2.needs_verification).toBe(false);
  });

  it("calcule la même maille que le client (geo.ts)", async () => {
    const { snapToCell } = await import("../../supabase/functions/_shared/geo.ts");
    for (const [lat, lng, m] of [[48.8566, 2.3522, 500], [43.2965, 5.3698, 1500], [-21.115, 55.536, 500], [50.63, 3.06, 1500]] as const) {
      const [row] = await sql.unsafe(`select * from app.snap($1, $2, $3)`, [lat, lng, m]);
      const js = snapToCell(lat, lng, m);
      expect(row!.lat).toBeCloseTo(js.lat, 5);
      expect(row!.lng).toBeCloseTo(js.lng, 5);
    }
  });

  it("refuse les coordonnées personnelles dans le commentaire public", async () => {
    await expectError(createReport(sql, { ...PARIS, categories: ["meal"], comment: "Appelez le 06 12 34 56 78" }), "comment_contact_info");
    await expectError(createReport(sql, { ...PARIS, categories: ["meal"], comment: "écrire à aide@exemple.fr" }), "comment_contact_info");
    await expectError(createReport(sql, { ...PARIS, categories: ["meal"], comment: "voir www.exemple.com" }), "comment_contact_info");
    expect(await sql.unsafe(`select count(*)::int n from app.reports`)).toEqual([{ n: 0 }]);
  });

  it("met en attente de validation humaine les contenus à risque", async () => {
    for (const comment of ["Il s'appelle Karim", "Elle est diabétique", "12 rue des Lilas, 3e étage", "quel connard"]) {
      const r = await createReport(sql, { ...PARIS, categories: ["meal"], comment }, freshKey());
      expect(r.status, comment).toBe("pending");
      await call(sql, "app.remove_report", r.report_id);
    }
    const ok = await createReport(sql, { ...PARIS, categories: ["meal"], comment: "Près de la sortie du métro, en soirée" });
    expect(ok.status).toBe("published");
  });

  it("téléphone privé : format vérifié et accord du titulaire obligatoire", async () => {
    await expectError(createReport(sql, { ...PARIS, categories: ["meal"], phone: "06 12 34 56 78" }), "phone_consent_required");
    await expectError(createReport(sql, { ...PARIS, categories: ["meal"], phone: "12", phone_consent: true }), "phone_invalid");
    const r = await createReport(sql, { ...PARIS, categories: ["meal"], phone: "06 12 34 56 78", phone_consent: true });
    const [c] = await sql.unsafe(`select phone from app.report_contacts where report_id = $1`, [r.report_id]);
    expect(c!.phone).toBe("0612345678");
  });

  it("valide le nombre de bénéficiaires", async () => {
    await expectError(createReport(sql, { ...PARIS, categories: ["meal"], beneficiaries: 0 }), "invalid_beneficiaries");
    await expectError(createReport(sql, { ...PARIS, categories: ["meal"], beneficiaries: 500 }), "invalid_beneficiaries");
    const r = await createReport(sql, { ...PARIS, categories: ["meal"], beneficiaries: 3 });
    expect((await reportOf(r.report_id)).beneficiaries).toBe(3);
  });

  it("ignore un nom de commune contenant des données à risque", async () => {
    const r = await createReport(sql, { ...PARIS, categories: ["meal"], city_name: "appelez 0612345678" });
    expect((await reportOf(r.report_id)).city_name).toBeNull();
  });
});

describe("dédoublonnage", () => {
  it("un même besoin dans la même zone reconfirme l'existant au lieu d'en créer un", async () => {
    const a = await createReport(sql, { ...PARIS, categories: ["meal"] });
    const b = await createReport(sql, { lat: PARIS.lat + 0.001, lng: PARIS.lng + 0.001, categories: ["meal"] });
    expect(b.status).toBe("duplicate");
    expect(b.merged[0].need_id).toBe(a.need_ids[0]);
    expect((await needOf(a.need_ids[0])).confirmations).toBe(2);
  });

  it("seules les nouvelles catégories créent un signalement", async () => {
    await createReport(sql, { ...PARIS, categories: ["meal"] });
    const b = await createReport(sql, { ...PARIS, categories: ["meal", "blankets"] });
    expect(b.status).toBe("published");
    expect(b.need_ids).toHaveLength(1);
    expect(b.merged).toHaveLength(1);
  });

  it("des zones éloignées restent distinctes", async () => {
    await createReport(sql, { ...PARIS, categories: ["meal"] });
    expect((await createReport(sql, { ...LYON, categories: ["meal"] })).status).toBe("published");
  });
});

describe("besoins indépendants et statuts", () => {
  it("apporter un repas laisse le besoin de couverture actif", async () => {
    const r = await createReport(sql, { ...PARIS, categories: ["meal", "blankets"] });
    const [meal, blanket] = await sql.unsafe(`select id, category from app.needs where report_id = $1 order by category desc`, [r.report_id]);
    expect(meal!.category).toBe("meal");
    const h = await call(sql, "app.declare_help", meal!.id, 1, true, freshKey());
    expect(h.need_status).toBe("delivered");
    expect((await needOf(blanket!.id)).status).toBe("active");
  });

  it("intention d'aide : prévue, puis confirmée apportée", async () => {
    const r = await createReport(sql, { ...PARIS, categories: ["meal"], beneficiaries: 2 });
    const need = r.need_ids[0];
    const h = await call(sql, "app.declare_help", need, 1, false, freshKey());
    expect(h.need_status).toBe("planned");
    expect(h.token).toMatch(/^h_/);
    // 1 repas sur 2 : le besoin reste ouvert
    const d1 = await call(sql, "app.help_action", h.token, "deliver", null, freshKey());
    expect(d1.need_status).toBe("active");
    const h2 = await call(sql, "app.declare_help", need, 1, false, freshKey());
    const d2 = await call(sql, "app.help_action", h2.token, "deliver", null, freshKey());
    expect(d2.need_status).toBe("delivered");
    expect((await needOf(need)).delivered_qty).toBe(2);
    // un jeton ne sert qu'une fois
    await expectError(call(sql, "app.help_action", h2.token, "deliver", null, freshKey()), "invalid_state");
    await expectError(call(sql, "app.help_action", "h_" + "x".repeat(32), "deliver", null, freshKey()), "invalid_token");
  });

  it("annuler une promesse libère le besoin", async () => {
    const r = await createReport(sql, { ...PARIS, categories: ["water"] });
    const h = await call(sql, "app.declare_help", r.need_ids[0], 1, false, freshKey());
    await call(sql, "app.help_action", h.token, "cancel", null, freshKey());
    expect((await needOf(r.need_ids[0])).status).toBe("active");
  });

  it("une promesse non confirmée expire automatiquement et libère le besoin", async () => {
    const r = await createReport(sql, { ...PARIS, categories: ["water"] });
    const h = await call(sql, "app.declare_help", r.need_ids[0], 1, false, freshKey());
    await sql.unsafe(`update app.help_intents set expires_at = now() - interval '1 minute' where id = $1`, [h.intent_id]);
    const m = await call(sql, "app.run_maintenance");
    expect(m.expired_intents).toBe(1);
    expect((await needOf(r.need_ids[0])).status).toBe("active");
    await expectError(call(sql, "app.help_action", h.token, "deliver", null, freshKey()), "invalid_state");
  });

  it("refuse une quantité invalide", async () => {
    const r = await createReport(sql, { ...PARIS, categories: ["meal"] });
    await expectError(call(sql, "app.declare_help", r.need_ids[0], 0, false, freshKey()), "invalid_quantity");
    await expectError(call(sql, "app.declare_help", r.need_ids[0], 99, false, freshKey()), "invalid_quantity");
  });
});

describe("expirations", () => {
  it("durées par défaut : 12 h alimentation, 72 h hygiène, 7 jours vêtements", async () => {
    const r = await createReport(sql, { ...PARIS, categories: ["meal", "water", "hygiene", "clothes", "shoes", "blankets"] });
    const rows = await sql.unsafe(`select category, round(extract(epoch from expires_at - created_at) / 3600) h from app.needs where report_id = $1`, [r.report_id]);
    const h = Object.fromEntries(rows.map((x) => [x.category, Number(x.h)]));
    expect(h).toEqual({ meal: 12, water: 12, hygiene: 72, clothes: 168, shoes: 168, blankets: 168 });
  });

  it("la durée suit la configuration administrateur", async () => {
    await sql.unsafe(`update app.categories set ttl_hours = 6 where code = 'meal'`);
    const r = await createReport(sql, { ...PARIS, categories: ["meal"] });
    const [row] = await sql.unsafe(`select round(extract(epoch from expires_at - created_at) / 3600) h from app.needs where id = $1`, [r.need_ids[0]]);
    expect(Number(row!.h)).toBe(6);
  });

  it("un besoin expiré disparaît de la carte, même avant la maintenance", async () => {
    const r = await createReport(sql, { ...PARIS, categories: ["meal"] });
    await sql.unsafe(`update app.needs set expires_at = now() - interval '1 second' where id = $1`, [r.need_ids[0]]);
    expect(await sql.unsafe(`select * from public.public_needs($1, $2, 10)`, [PARIS.lat, PARIS.lng])).toHaveLength(0);
    await call(sql, "app.run_maintenance");
    expect((await needOf(r.need_ids[0])).status).toBe("expired");
  });

  it("reconfirmer prolonge le besoin", async () => {
    const r = await createReport(sql, { ...PARIS, categories: ["meal"] });
    await sql.unsafe(`update app.needs set expires_at = now() + interval '1 hour', last_confirmed_at = now() - interval '11 hours' where id = $1`, [r.need_ids[0]]);
    const c = await call(sql, "app.reconfirm_need", r.need_ids[0], freshKey(), null);
    expect(new Date(c.expires_at).getTime() - Date.now()).toBeGreaterThan(11 * 3600 * 1000);
    expect((await needOf(r.need_ids[0])).confirmations).toBe(2);
  });

  it("purge : téléphone supprimé à l'expiration, commentaire après rétention, puis localisation généralisée", async () => {
    const r = await createReport(sql, { ...PARIS, categories: ["meal"], comment: "Près de la gare", phone: "0612345678", phone_consent: true });
    await sql.unsafe(`update app.needs set expires_at = now() - interval '1 hour' where report_id = $1`, [r.report_id]);
    await call(sql, "app.run_maintenance");
    expect(await sql.unsafe(`select * from app.report_contacts`)).toHaveLength(0);
    expect((await reportOf(r.report_id)).comment).toBe("Près de la gare");
    await sql.unsafe(`update app.needs set expires_at = now() - interval '8 days' where report_id = $1`, [r.report_id]);
    await call(sql, "app.run_maintenance");
    expect((await reportOf(r.report_id)).comment).toBeNull();
    await sql.unsafe(`update app.needs set expires_at = now() - interval '31 days' where report_id = $1`, [r.report_id]);
    await call(sql, "app.run_maintenance");
    const rep = await reportOf(r.report_id);
    expect(rep.generalized).toBe(true);
    expect(rep.precision_m).toBe(10000);
    expect(rep.manage_token_hash).toBeNull();
    expect(rep.ip_hash).toBeNull();
  });
});

describe("jetons anonymes de l'auteur", () => {
  it("permet de supprimer son signalement sans compte", async () => {
    const r = await createReport(sql, { ...PARIS, categories: ["meal"], comment: "Près de la gare", phone: "0612345678", phone_consent: true });
    await call(sql, "app.report_action", r.token, "delete", null, null, freshKey());
    const rep = await reportOf(r.report_id);
    expect(rep.moderation).toBe("removed");
    expect(rep.comment).toBeNull();
    expect(await sql.unsafe(`select * from app.report_contacts`)).toHaveLength(0);
    expect(await sql.unsafe(`select * from public.public_needs($1, $2, 10)`, [PARIS.lat, PARIS.lng])).toHaveLength(0);
    // le jeton est invalidé
    await expectError(call(sql, "app.report_action", r.token, "reconfirm", null, null, freshKey()), "invalid_token");
  });

  it("l'auteur peut confirmer une aide reçue (aide confirmée)", async () => {
    const r = await createReport(sql, { ...PARIS, categories: ["meal"] });
    const h = await call(sql, "app.declare_help", r.need_ids[0], 2, true, freshKey());
    const st = await call(sql, "app.token_status", r.token);
    expect(st.pending_help).toHaveLength(1);
    await call(sql, "app.report_action", r.token, "corroborate", null, h.intent_id, freshKey());
    const stats = await call(sql, "public.public_stats");
    expect(stats.meals_declared).toBe(2);
    expect(stats.aids_confirmed).toBe(1);
  });

  it("le statut d'un jeton d'aide est consultable", async () => {
    const r = await createReport(sql, { ...PARIS, categories: ["meal"] });
    const h = await call(sql, "app.declare_help", r.need_ids[0], 1, false, freshKey());
    const st = await call(sql, "app.token_status", h.token);
    expect(st).toMatchObject({ type: "help", status: "declared", quantity: 1, report_id: r.report_id });
    expect(await call(sql, "app.token_status", "h_" + "a".repeat(32))).toBeNull();
  });
});

describe("abus et retrait", () => {
  it("une demande de retrait masque immédiatement le besoin", async () => {
    const r = await createReport(sql, { ...PARIS, categories: ["meal"] });
    const a = await call(sql, "app.abuse_report", r.report_id, "removal_request", "C'est moi, je ne veux pas apparaître", freshKey(), null);
    expect(a.hidden).toBe(true);
    expect((await reportOf(r.report_id)).moderation).toBe("pending");
  });

  it("un motif « obsolète » ne masque qu'à partir du seuil de signalements distincts", async () => {
    const r = await createReport(sql, { ...PARIS, categories: ["meal"] });
    expect((await call(sql, "app.abuse_report", r.report_id, "obsolete", null, freshKey(), null)).hidden).toBe(false);
    expect((await call(sql, "app.abuse_report", r.report_id, "obsolete", null, freshKey(), null)).hidden).toBe(true);
  });
});

describe("limitation de débit", () => {
  it("bloque au-delà du quota horaire de signalements", async () => {
    const key = freshKey();
    for (let i = 0; i < 6; i++) {
      await createReport(sql, { lat: 44 + i * 0.5, lng: 2, categories: ["meal"] }, key);
    }
    await expectError(createReport(sql, { lat: 47.5, lng: 2, categories: ["meal"] }, key), "rate_limited");
    // une autre empreinte n'est pas affectée
    expect((await createReport(sql, { lat: 47.5, lng: 2, categories: ["meal"] })).status).toBe("published");
  });
});

describe("statistiques publiques", () => {
  it("sont agrégées, réelles et excluent la démonstration", async () => {
    await createReport(sql, { ...PARIS, categories: ["meal", "water"], city_code: "75056", city_name: "Paris" });
    await createReport(sql, { ...LYON, categories: ["hygiene"], city_code: "69123", city_name: "Lyon", is_demo: true });
    const s = await call(sql, "public.public_stats");
    expect(s).toMatchObject({ active_needs: 2, active_cities: 1, meals_declared: 0, material_declared: 0, aids_confirmed: 0 });
  });

  it("le chargement de démonstration est refusé en production", async () => {
    const fs = await import("node:fs");
    await expect(sql.unsafe(fs.readFileSync("supabase/seed/demo.sql", "utf8"))).rejects.toThrow(/Refus/);
  });
});
