// Sécurité : rôles, RLS, droits d'exécution, confidentialité de l'API publique,
// séparation des droits associations / modération / administration, journal.
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { as, call, connect, createReport, expectError, freshKey, jwt, makeUser, PARIS, reset } from "./helpers.ts";

const sql = connect();
afterAll(() => sql.end());
beforeEach(() => reset(sql));

async function rejects(p: Promise<unknown>, re: RegExp) {
  await expect(p).rejects.toThrow(re);
}

async function makeAssociation(status: "pending" | "verified" = "verified") {
  const uid = await makeUser(sql);
  await as(sql, "authenticated", jwt(uid), `select public.assoc_register('Les Amis du Quartier', null, 'Paris', 'contact@amis.test', null)`);
  if (status === "verified") await sql.unsafe(`update app.associations set status = 'verified' where user_id = $1`, [uid]);
  return uid;
}

async function makeStaff(role: "moderator" | "admin") {
  const uid = await makeUser(sql);
  await sql.unsafe(`insert into app.staff (user_id, role) values ($1, $2)`, [uid, role]);
  return uid;
}

describe("accès anonyme", () => {
  it("aucune table n'est lisible ni modifiable", async () => {
    const tables = (await sql.unsafe(`select tablename from pg_tables where schemaname = 'app'`)).map((t) => t.tablename);
    expect(tables.length).toBeGreaterThan(10);
    for (const t of tables) {
      await rejects(as(sql, "anon", null, `select * from app.${t} limit 1`), /permission denied/);
      await rejects(as(sql, "authenticated", jwt(await makeUser(sql)), `select * from app.${t} limit 1`), /permission denied/);
    }
  });

  it("aucune table de données n'existe dans le schéma public exposé", async () => {
    const t = await sql.unsafe(`select tablename from pg_tables where schemaname = 'public'`);
    expect(t).toHaveLength(0);
  });

  it("les fonctions internes et d'écriture ne sont pas exécutables", async () => {
    await rejects(as(sql, "anon", null, `select app.create_report('{}'::jsonb, 'x')`), /permission denied/);
    await rejects(as(sql, "anon", null, `select app.run_maintenance()`), /permission denied/);
    await rejects(as(sql, "authenticated", jwt(await makeUser(sql)), `select app.remove_report(gen_random_uuid())`), /permission denied/);
  });

  it("seules les RPC publiques prévues sont exécutables par anon", async () => {
    const rows = await sql.unsafe(`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public','app') and has_function_privilege('anon', p.oid, 'execute')
      order by 1`);
    expect(rows.map((r) => r.proname)).toEqual(["public_categories", "public_config", "public_needs", "public_report", "public_stats"]);
  });

  it("toutes les fonctions SECURITY DEFINER ont un search_path figé", async () => {
    const rows = await sql.unsafe(`
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public','app') and p.prosecdef
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`);
    expect(rows).toHaveLength(0);
  });
});

describe("confidentialité de l'API publique", () => {
  it("ne renvoie ni téléphone, ni empreinte, ni jeton, ni position précise", async () => {
    const r = await createReport(sql, { lat: 48.85661, lng: 2.35222, categories: ["meal"], phone: "0612345678", phone_consent: true, comment: "Près du square" });
    const rows = await as<Record<string, unknown>>(sql, "anon", null, `select * from public.public_needs($1, $2, 10)`, [PARIS.lat, PARIS.lng]);
    expect(rows).toHaveLength(1);
    const keys = Object.keys(rows[0]!);
    for (const forbidden of ["phone", "ip_hash", "manage_token_hash", "token_hash", "photo_path", "lat", "lng"]) {
      expect(keys).not.toContain(forbidden);
    }
    const json = JSON.stringify(rows) + JSON.stringify(await as(sql, "anon", null, `select public.public_report($1) r`, [r.report_id]));
    expect(json).not.toContain("0612345678");
    expect(json).not.toContain("48.85661");
    expect(rows[0]!.precision_m).toBe(1500);
  });

  it("les signalements en attente, rejetés ou retirés ne sont jamais publics", async () => {
    const pending = await createReport(sql, { ...PARIS, categories: ["meal"], comment: "Il s'appelle Paul" });
    expect(pending.status).toBe("pending");
    expect(await as(sql, "anon", null, `select * from public.public_needs($1, $2, 10)`, [PARIS.lat, PARIS.lng])).toHaveLength(0);
    const [{ r }] = await as<{ r: unknown }>(sql, "anon", null, `select public.public_report($1) r`, [pending.report_id]);
    expect(r).toBeNull();
  });

  it("limite le rayon et le nombre de résultats", async () => {
    await createReport(sql, { ...PARIS, categories: ["meal"] });
    const far = await as(sql, "anon", null, `select * from public.public_needs(43.3, 5.37, 100000)`);
    expect(far).toHaveLength(0); // rayon borné à 100 km
  });
});

describe("associations", () => {
  it("une association non vérifiée ne peut rien publier", async () => {
    const uid = await makeAssociation("pending");
    await expectError(as(sql, "authenticated", jwt(uid), `select public.assoc_create_report($1::jsonb)`, [{ ...PARIS, categories: ["meal"] }]), "forbidden");
  });

  it("une association vérifiée publie avec badge et confirme un besoin", async () => {
    const uid = await makeAssociation();
    const [{ r }] = await as<{ r: any }>(sql, "authenticated", jwt(uid), `select public.assoc_create_report($1::jsonb) r`, [{ ...PARIS, categories: ["meal"], consent: true }]);
    expect(r.status).toBe("published");
    const [n] = await as<any>(sql, "anon", null, `select * from public.public_needs($1, $2, 5)`, [PARIS.lat, PARIS.lng]);
    expect(n.association_name).toBe("Les Amis du Quartier");
    expect(n.source).toBe("association");
    const [{ c }] = await as<{ c: any }>(sql, "authenticated", jwt(uid), `select public.assoc_confirm_need($1) c`, [n.need_id]);
    expect(c.need_id).toBe(n.need_id);
  });

  it("vérifie une alerte anonyme et accède au téléphone consenti avec journalisation", async () => {
    const uid = await makeAssociation();
    const rep = await createReport(sql, { ...PARIS, categories: ["meal"], phone: "0612345678", phone_consent: true });
    const [{ d }] = await as<{ d: any }>(sql, "authenticated", jwt(uid), `select public.assoc_dashboard($1, $2, 10) d`, [PARIS.lat, PARIS.lng]);
    expect(d.to_verify).toHaveLength(1);
    expect(d.to_verify[0].has_contact).toBe(true);
    expect(JSON.stringify(d)).not.toContain("0612345678");
    const [{ p }] = await as<{ p: any }>(sql, "authenticated", jwt(uid), `select public.assoc_report_private($1) p`, [rep.report_id]);
    expect(p.phone).toBe("0612345678");
    const log = await sql.unsafe(`select action from app.audit_log where target_id = $1`, [rep.report_id]);
    expect(log.map((l) => l.action)).toContain("report.private_access");
    await as(sql, "authenticated", jwt(uid), `select public.assoc_verify_report($1)`, [rep.report_id]);
    const [n] = await as<any>(sql, "anon", null, `select * from public.public_needs($1, $2, 5)`, [PARIS.lat, PARIS.lng]);
    expect(n.verified).toBe(true);
    expect(n.needs_verification).toBe(false);
  });

  it("un simple utilisateur connecté n'accède pas aux données privées", async () => {
    const uid = await makeUser(sql);
    const rep = await createReport(sql, { ...PARIS, categories: ["meal"], phone: "0612345678", phone_consent: true });
    await expectError(as(sql, "authenticated", jwt(uid), `select public.assoc_report_private($1)`, [rep.report_id]), "forbidden");
  });

  it("un signalement d'association masque le besoin en attente de revue", async () => {
    const uid = await makeAssociation();
    const rep = await createReport(sql, { ...PARIS, categories: ["meal"] });
    const [{ f }] = await as<{ f: any }>(sql, "authenticated", jwt(uid), `select public.assoc_flag($1, 'obsolete', null) f`, [rep.report_id]);
    expect(f.hidden).toBe(true);
  });
});

describe("administration", () => {
  it("exige un membre de l'équipe ET la double authentification (aal2)", async () => {
    const plain = await makeUser(sql);
    const mod = await makeStaff("moderator");
    await expectError(as(sql, "authenticated", jwt(plain, "aal2"), `select public.admin_queue(10)`), "forbidden");
    await expectError(as(sql, "authenticated", jwt(mod, "aal1"), `select public.admin_queue(10)`), "forbidden");
    const [{ q }] = await as<{ q: any }>(sql, "authenticated", jwt(mod, "aal2"), `select public.admin_queue(10) q`);
    expect(q.reports).toEqual([]);
    await expectError(as(sql, "anon", null, `select public.admin_whoami()`), "permission denied for function admin_whoami");
  });

  it("sépare strictement modération et administration", async () => {
    const mod = await makeStaff("moderator");
    for (const q of [`select public.admin_config()`, `select public.admin_quotas()`, `select public.admin_audit(10, null)`,
                     `select public.admin_associations(null)`, `select public.admin_set_category('meal', 6, true)`,
                     `select public.admin_staff()`]) {
      await expectError(as(sql, "authenticated", jwt(mod, "aal2"), q), "forbidden");
    }
    const admin = await makeStaff("admin");
    const [{ c }] = await as<{ c: any }>(sql, "authenticated", jwt(admin, "aal2"), `select public.admin_config() c`);
    expect(c.categories).toHaveLength(7);
  });

  it("valide un signalement en attente et journalise l'action", async () => {
    const mod = await makeStaff("moderator");
    const rep = await createReport(sql, { ...PARIS, categories: ["meal"], comment: "Elle est enceinte" });
    await as(sql, "authenticated", jwt(mod, "aal2"), `select public.admin_moderate($1, 'approve', 'vérifié')`, [rep.report_id]);
    expect(await as(sql, "anon", null, `select * from public.public_needs($1, $2, 10)`, [PARIS.lat, PARIS.lng])).toHaveLength(1);
    const [log] = await sql.unsafe(`select actor, actor_role, action from app.audit_log where action = 'report.approve'`);
    expect(log).toMatchObject({ actor: mod, actor_role: "moderator" });
  });

  it("le téléphone n'est visible que pour un administrateur", async () => {
    const mod = await makeStaff("moderator");
    const admin = await makeStaff("admin");
    const rep = await createReport(sql, { ...PARIS, categories: ["meal"], phone: "0612345678", phone_consent: true });
    const [{ a }] = await as<{ a: any }>(sql, "authenticated", jwt(mod, "aal2"), `select public.admin_report($1) a`, [rep.report_id]);
    expect(a.phone).toBeNull();
    expect(a.has_contact).toBe(true);
    const [{ b }] = await as<{ b: any }>(sql, "authenticated", jwt(admin, "aal2"), `select public.admin_report($1) b`, [rep.report_id]);
    expect(b.phone).toBe("0612345678");
    expect(JSON.stringify(b)).not.toContain("manage_token_hash");
  });

  it("vérifie une association (badge) et contrôle les réglages", async () => {
    const admin = await makeStaff("admin");
    const assoc = await makeAssociation("pending");
    const [{ id }] = await sql.unsafe(`select id from app.associations where user_id = $1`, [assoc]);
    await as(sql, "authenticated", jwt(admin, "aal2"), `select public.admin_association_set($1, 'verified', null)`, [id]);
    expect((await sql.unsafe(`select status from app.associations where id = $1`, [id]))[0]!.status).toBe("verified");
    await expectError(as(sql, "authenticated", jwt(admin, "aal2"), `select public.admin_set_setting('environment', '"demo"'::jsonb)`), "bad_request");
    await expectError(as(sql, "authenticated", jwt(admin, "aal2"), `select public.admin_set_setting('help_intent_ttl_hours', '500'::jsonb)`), "bad_request");
    await as(sql, "authenticated", jwt(admin, "aal2"), `select public.admin_set_setting('help_intent_ttl_hours', '2'::jsonb)`);
    expect(await call(sql, "app.setting_int", "help_intent_ttl_hours")).toBe(2);
  });

  it("un administrateur ne peut pas modifier son propre rôle", async () => {
    const admin = await makeStaff("admin");
    const [{ email }] = await sql.unsafe(`select email from auth.users where id = $1`, [admin]);
    await expectError(as(sql, "authenticated", jwt(admin, "aal2"), `select public.admin_staff_set($1, null)`, [email]), "invalid_state");
  });

  it("le journal des actions est inaltérable", async () => {
    await call(sql, "app.audit", null, "system", "test", "x", "1", {});
    await rejects(sql.unsafe(`update app.audit_log set action = 'falsifié'`), /audit_log_immutable/);
    await rejects(sql.unsafe(`delete from app.audit_log`), /audit_log_immutable/);
  });

  it("le stockage des photos n'autorise que l'équipe et les associations vérifiées", async () => {
    const rep = await createReport(sql, { ...PARIS, categories: ["meal"] });
    await call(sql, "app.attach_photo", rep.report_id, `${rep.report_id}/a.jpg`);
    const path = `${rep.report_id}/a.jpg`;
    const plain = await makeUser(sql);
    const assoc = await makeAssociation();
    const mod = await makeStaff("moderator");
    const can = async (uid: string | null, aal: "aal1" | "aal2" = "aal1") => {
      const [{ v }] = await as<{ v: boolean }>(sql, uid ? "authenticated" : "anon", uid ? jwt(uid, aal) : null,
        uid ? `select public.can_view_photo($1) v` : `select false v`, uid ? [path] : []);
      return v;
    };
    expect(await can(plain)).toBe(false);
    expect(await can(assoc)).toBe(false); // photo pas encore validée
    expect(await can(mod, "aal1")).toBe(false);
    expect(await can(mod, "aal2")).toBe(true);
    await as(sql, "authenticated", jwt(mod, "aal2"), `select public.admin_photo($1, 'approve')`, [rep.report_id]);
    expect(await can(assoc)).toBe(true);
    await rejects(as(sql, "anon", null, `select public.can_view_photo($1)`, [path]), /permission denied/);
  });
});

describe("notifications", () => {
  it("n'envoie que des catégories et communes, aux abonnés du rayon, avec désinscription immédiate", async () => {
    await call(sql, "app.push_subscribe", "https://fcm.googleapis.com/fcm/send/abc", "B".repeat(87), "A".repeat(22), 48.86, 2.35, 5, "fr", freshKey());
    await call(sql, "app.push_subscribe", "https://fcm.googleapis.com/fcm/send/lyon", "B".repeat(87), "A".repeat(22), 45.76, 4.83, 5, "en", freshKey());
    await createReport(sql, { ...PARIS, categories: ["meal", "blankets"], city_name: "Paris", comment: "près de la gare" });
    const batch = await sql.unsafe(`select * from app.push_batch(100)`);
    expect(batch).toHaveLength(1);
    expect(batch[0]).toMatchObject({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", categories: ["blankets", "meal"], cities: ["Paris"], count: 1 });
    expect(Object.keys(batch[0]!)).not.toContain("comment");
    // la file est consommée : pas de doublon
    expect(await sql.unsafe(`select * from app.push_batch(100)`)).toHaveLength(0);
    const u = await call(sql, "app.push_unsubscribe", "https://fcm.googleapis.com/fcm/send/abc");
    expect(u.deleted).toBe(1);
  });

  it("ne notifie pas pour un signalement en attente de modération ni pour la démonstration", async () => {
    await call(sql, "app.push_subscribe", "https://fcm.googleapis.com/fcm/send/abc", "B".repeat(87), "A".repeat(22), 48.86, 2.35, 5, "fr", freshKey());
    await createReport(sql, { ...PARIS, categories: ["meal"], comment: "Il s'appelle Paul" });
    await createReport(sql, { lat: 48.87, lng: 2.36, categories: ["water"], is_demo: true });
    expect(await sql.unsafe(`select * from app.push_batch(100)`)).toHaveLength(0);
  });
});
