// Images minimales construites octet par octet pour tester le nettoyage des métadonnées.

const bytes = (s: string) => [...s].map((c) => c.charCodeAt(0));
const be16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const be32 = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
const le32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];

function seg(marker: number, payload: number[]) {
  return [0xff, marker, ...be16(payload.length + 2), ...payload];
}

export function jpegWithExif(): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8,
    ...seg(0xe0, [...bytes("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...seg(0xe1, [...bytes("Exif\0\0"), ...bytes("GPSLatitude=48.8566;GPSLongitude=2.3522")]),
    ...seg(0xed, bytes("Photoshop 3.0\0IPTC:Nom=Jean")),
    ...seg(0xfe, bytes("commentaire secret")),
    ...seg(0xdb, new Array(65).fill(1)),
    ...seg(0xda, [1, 1, 0, 0, 0x3f, 0]),
    0x12, 0x34, 0x56, 0xff, 0x00, 0x78,
    0xff, 0xd9,
  ]);
}

// CRC32 pour des blocs PNG valides
const table = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(data: number[]) {
  let c = 0xffffffff;
  for (const b of data) c = table[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: number[]) {
  const td = [...bytes(type), ...data];
  return [...be32(data.length), ...td, ...be32(crc32(td))];
}

export function pngWithText(): Uint8Array {
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...chunk("IHDR", [...be32(1), ...be32(1), 8, 2, 0, 0, 0]),
    ...chunk("tEXt", bytes("Author\0Jean Dupont")),
    ...chunk("eXIf", bytes("MM\0*GPS")),
    ...chunk("IDAT", [0x78, 0x9c, 0x63, 0x60, 0, 0, 0, 4, 0, 1]),
    ...chunk("IEND", []),
  ]);
}

function riff(type: string, data: number[]) {
  const pad = data.length % 2 ? [0] : [];
  return [...bytes(type), ...le32(data.length), ...data, ...pad];
}

export function webpWithExif(animated = false): Uint8Array {
  const flags = 0x08 | 0x04 | (animated ? 0x02 : 0);
  const body = [
    ...bytes("WEBP"),
    ...riff("VP8X", [flags, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
    ...riff("VP8 ", new Array(11).fill(7)),
    ...riff("EXIF", bytes("GPS 48.85 2.35")),
    ...riff("XMP ", bytes("<x:xmpmeta>Jean</x:xmpmeta>")),
  ];
  return new Uint8Array([...bytes("RIFF"), ...le32(body.length), ...body]);
}
