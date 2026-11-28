import { describe, expect, it } from "vitest";
import { isAllowedPushEndpoint, normalizePhone } from "../../supabase/functions/_shared/domain.ts";
import { coarse, distanceKm, isInFrance, snapToCell } from "../../supabase/functions/_shared/geo.ts";
import { rateKey, timingSafeEqual, toApiError } from "../../supabase/functions/_shared/http.ts";
import { ImageError, sanitizeImage, sniffImage } from "../../supabase/functions/_shared/image.ts";
import { buildPushPayload } from "../../supabase/functions/_shared/push-messages.ts";
import { jpegWithExif, pngWithText, webpWithExif } from "../fixtures/images.ts";

const text = (b: Uint8Array) => Buffer.from(b).toString("latin1");

describe("géographie", () => {
  it("arrondit à une maille stable (idempotente) qui contient le point", () => {
    const c = snapToCell(48.85661, 2.35222, 1500);
    expect(snapToCell(c.lat, c.lng, 1500)).toEqual(c);
    expect(distanceKm(c, { lat: 48.85661, lng: 2.35222 })).toBeLessThan(1.1);
    expect(c).not.toEqual({ lat: 48.85661, lng: 2.35222 });
  });

  it("couvre la métropole et les outre-mer, exclut l'étranger", () => {
    expect(isInFrance(48.85, 2.35)).toBe(true); // Paris
    expect(isInFrance(42.7, 9.45)).toBe(true); // Bastia
    expect(isInFrance(-20.88, 55.45)).toBe(true); // Saint-Denis (La Réunion)
    expect(isInFrance(16.24, -61.53)).toBe(true); // Pointe-à-Pitre
    expect(isInFrance(-22.27, 166.45)).toBe(true); // Nouméa
    expect(isInFrance(40.42, -3.7)).toBe(false); // Madrid
    expect(isInFrance(NaN, 2)).toBe(false);
  });

  it("distance Paris–Lyon ≈ 392 km ; arrondi grossier à ~1 km", () => {
    expect(distanceKm({ lat: 48.8566, lng: 2.3522 }, { lat: 45.764, lng: 4.8357 })).toBeCloseTo(392, -1);
    expect(coarse(48.85661, 2.35222)).toEqual({ lat: 48.86, lng: 2.35 });
  });
});

describe("photos : formats et métadonnées", () => {
  it("détecte le format par signature", () => {
    expect(sniffImage(jpegWithExif())).toBe("jpeg");
    expect(sniffImage(pngWithText())).toBe("png");
    expect(sniffImage(webpWithExif())).toBe("webp");
    expect(sniffImage(new TextEncoder().encode("<svg/>"))).toBeNull();
  });

  it("JPEG : supprime EXIF/GPS, IPTC et commentaires, garde les données d'image", () => {
    const out = sanitizeImage(jpegWithExif()).bytes;
    expect(text(out)).not.toMatch(/Exif|GPS|IPTC|commentaire/);
    expect(text(out)).toContain("JFIF");
    expect([...out.slice(-2)]).toEqual([0xff, 0xd9]);
  });

  it("PNG : supprime tEXt et eXIf", () => {
    const out = sanitizeImage(pngWithText()).bytes;
    expect(text(out)).not.toMatch(/Jean|GPS|tEXt|eXIf/);
    expect(text(out)).toContain("IDAT");
  });

  it("WebP : supprime EXIF et XMP, met à jour l'en-tête ; refuse l'animation", () => {
    const out = sanitizeImage(webpWithExif()).bytes;
    expect(text(out)).not.toMatch(/GPS|xmpmeta|EXIF|XMP/);
    const size = out[4]! | (out[5]! << 8) | (out[6]! << 16) | (out[7]! << 24);
    expect(size).toBe(out.length - 8);
    expect(out[20]! & 0x0c).toBe(0);
    expect(() => sanitizeImage(webpWithExif(true))).toThrow(ImageError);
  });

  it("refuse les fichiers trop lourds ou tronqués", () => {
    expect(() => sanitizeImage(new Uint8Array(3 * 1024 * 1024))).toThrow("photo_too_large");
    expect(() => sanitizeImage(jpegWithExif().slice(0, 12))).toThrow("photo_invalid");
  });
});

describe("sécurité HTTP", () => {
  it("empreinte d'IP : stable dans la journée, différente le lendemain, sans l'IP en clair", async () => {
    const d1 = new Date("2026-11-28T10:00:00Z");
    const a = await rateKey("203.0.113.7", "secret".repeat(6), d1);
    expect(a).toBe(await rateKey("203.0.113.7", "secret".repeat(6), new Date("2026-11-28T23:00:00Z")));
    expect(a).not.toBe(await rateKey("203.0.113.7", "secret".repeat(6), new Date("2026-11-29T01:00:00Z")));
    expect(a).not.toContain("203");
  });

  it("comparaison à temps constant et codes d'erreur stables", () => {
    expect(timingSafeEqual("abc", "abc")).toBe(true);
    expect(timingSafeEqual("abc", "abd")).toBe(false);
    expect(timingSafeEqual("abc", "abcd")).toBe(false);
    expect(toApiError(new Error("rate_limited")).status).toBe(429);
    expect(toApiError(new Error("syntax error at or near")).code).toBe("server_error");
  });

  it("n'accepte que des services push connus en HTTPS", () => {
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/x")).toBe(true);
    expect(isAllowedPushEndpoint("https://web.push.apple.com/abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x")).toBe(true);
    expect(isAllowedPushEndpoint("http://fcm.googleapis.com/x")).toBe(false);
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com.evil.test/x")).toBe(false);
    expect(isAllowedPushEndpoint("https://user:pw@fcm.googleapis.com/x")).toBe(false);
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com:8443/x")).toBe(false);
  });

  it("normalise les téléphones français et internationaux", () => {
    expect(normalizePhone("06 12 34 56 78")).toBe("0612345678");
    expect(normalizePhone("0033 6 12 34 56 78")).toBe("+33612345678");
    expect(normalizePhone("12")).toBeNull();
  });
});

describe("notifications", () => {
  it("ne contient que catégories, communes et une zone arrondie, dans la langue de l'abonné", () => {
    const p = buildPushPayload({ lang: "fr", categories: ["meal", "blankets"], cities: ["Lyon"], count: 2, center_lat: 45.76412, center_lng: 4.83571 });
    expect(p.body).toBe("2 nouveaux besoins près de Lyon · repas, couvertures");
    expect(p.url).toBe("/?lat=45.76&lng=4.84");
    expect(buildPushPayload({ lang: "ar", categories: ["water"], cities: [], count: 1, center_lat: 1, center_lng: 1 }).body).toContain("ماء");
    expect(buildPushPayload({ lang: "xx", categories: ["water"], cities: [], count: 1, center_lat: 1, center_lng: 1 }).body).toContain("eau");
  });
});
