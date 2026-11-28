// Contrôle et nettoyage des images côté serveur (indépendant du navigateur).
// - Formats acceptés : JPEG, PNG, WebP (détection par signature, jamais par extension).
// - Taille maximale : 2 Mo.
// - Suppression des métadonnées : EXIF (dont GPS), XMP, IPTC, commentaires, textes.
// Le client réencode déjà l'image (ce qui retire l'EXIF), mais ce contrôle serveur
// ne fait aucune confiance au client.

export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;

export type ImageKind = "jpeg" | "png" | "webp";

export const IMAGE_MIME: Record<ImageKind, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export function sniffImage(b: Uint8Array): ImageKind | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
      b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "png";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return "webp";
  return null;
}

function ascii(b: Uint8Array, off: number, len: number): string {
  let s = "";
  for (let i = off; i < off + len && i < b.length; i++) s += String.fromCharCode(b[i]!);
  return s;
}

export class ImageError extends Error {
  code: "photo_invalid" | "photo_too_large";
  constructor(code: "photo_invalid" | "photo_too_large") {
    super(code);
    this.code = code;
  }
}

/** Valide l'image et renvoie une copie sans métadonnées. */
export function sanitizeImage(input: Uint8Array): { kind: ImageKind; bytes: Uint8Array } {
  if (input.length > PHOTO_MAX_BYTES) throw new ImageError("photo_too_large");
  const kind = sniffImage(input);
  if (!kind) throw new ImageError("photo_invalid");
  const bytes = kind === "jpeg" ? stripJpeg(input) : kind === "png" ? stripPng(input) : stripWebp(input);
  return { kind, bytes };
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

/** JPEG : conserve SOI, tables et données ; retire APP1–APP15 (sauf Adobe) et COM. */
export function stripJpeg(b: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) throw new ImageError("photo_invalid");
    let marker = b[i + 1];
    // octets de remplissage 0xFF
    while (marker === 0xff && i + 2 < b.length) {
      i++;
      marker = b[i + 1];
    }
    if (marker === undefined) throw new ImageError("photo_invalid");
    // marqueurs sans longueur
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      parts.push(b.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (marker === 0xd9) {
      parts.push(b.subarray(i, i + 2));
      break;
    }
    if (i + 4 > b.length) throw new ImageError("photo_invalid");
    const len = (b[i + 2]! << 8) | b[i + 3]!;
    if (len < 2 || i + 2 + len > b.length) throw new ImageError("photo_invalid");
    const seg = b.subarray(i, i + 2 + len);
    if (marker === 0xda) {
      // Début des données compressées : on copie la suite telle quelle.
      parts.push(b.subarray(i));
      break;
    }
    const isApp = marker >= 0xe0 && marker <= 0xef;
    const keepApp0 = marker === 0xe0 && ascii(b, i + 4, 5) === "JFIF\0";
    const keepAdobe = marker === 0xee && ascii(b, i + 4, 5) === "Adobe";
    if ((isApp && !keepApp0 && !keepAdobe) || marker === 0xfe) {
      // métadonnée supprimée
    } else {
      parts.push(seg);
    }
    i += 2 + len;
  }
  return concat(parts);
}

const PNG_KEEP = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "sBIT", "pHYs", "bKGD"]);

/** PNG : liste blanche de blocs (supprime tEXt, iTXt, zTXt, eXIf, tIME…). */
export function stripPng(b: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8;
  let sawEnd = false;
  while (i + 12 <= b.length) {
    const len = ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!;
    const type = ascii(b, i + 4, 4);
    const end = i + 12 + len;
    if (end > b.length) throw new ImageError("photo_invalid");
    if (PNG_KEEP.has(type)) parts.push(b.subarray(i, end));
    i = end;
    if (type === "IEND") {
      sawEnd = true;
      break;
    }
  }
  if (!sawEnd) throw new ImageError("photo_invalid");
  return concat(parts);
}

/** WebP : retire les blocs EXIF et XMP et met à jour l'en-tête VP8X. Refuse les animations. */
export function stripWebp(b: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [];
  let i = 12;
  let vp8xIndex = -1;
  while (i + 8 <= b.length) {
    const type = ascii(b, i, 4);
    const len = b[i + 4]! | (b[i + 5]! << 8) | (b[i + 6]! << 16) | ((b[i + 7]! << 24) >>> 0);
    const padded = len + (len % 2);
    const end = i + 8 + padded;
    if (i + 8 + len > b.length) throw new ImageError("photo_invalid");
    if (type === "ANIM" || type === "ANMF") throw new ImageError("photo_invalid");
    if (type !== "EXIF" && type !== "XMP ") {
      const chunk = b.slice(i, Math.min(end, b.length));
      if (type === "VP8X") vp8xIndex = parts.length;
      parts.push(chunk);
    }
    i = end;
  }
  if (vp8xIndex >= 0) {
    const vp8x = parts[vp8xIndex]!;
    // drapeaux : bit 3 = EXIF, bit 2 = XMP, bit 1 = animation
    if (vp8x[8]! & 0x02) throw new ImageError("photo_invalid");
    vp8x[8] = vp8x[8]! & ~0x0c;
  }
  const body = concat(parts);
  const header = new Uint8Array(12);
  header.set([0x52, 0x49, 0x46, 0x46]);
  const size = body.length + 4;
  header[4] = size & 0xff;
  header[5] = (size >> 8) & 0xff;
  header[6] = (size >> 16) & 0xff;
  header[7] = (size >>> 24) & 0xff;
  header.set([0x57, 0x45, 0x42, 0x50], 8);
  return concat([header, body]);
}
