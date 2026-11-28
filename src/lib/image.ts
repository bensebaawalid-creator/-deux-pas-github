// Préparation locale de la photo de repère, avant tout envoi :
// - réencodage (supprime EXIF, GPS et autres métadonnées) et redimensionnement ;
// - détection de visage locale si le navigateur la propose (API FaceDetector).
// Ces contrôles améliorent l'expérience mais ne remplacent JAMAIS les contrôles
// serveur (nettoyage des métadonnées, formats) ni la validation humaine.

export const MAX_SIDE = 1280;
export const MAX_INPUT_BYTES = 15 * 1024 * 1024;

export interface PreparedPhoto {
  blob: Blob;
  url: string;
  faceDetected: boolean;
}

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ("createImageBitmap" in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      /* repli */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

interface FaceDetectorLike {
  detect(source: CanvasImageSource): Promise<unknown[]>;
}

async function detectFaces(canvas: HTMLCanvasElement): Promise<boolean> {
  const FD = (window as unknown as { FaceDetector?: new (o?: object) => FaceDetectorLike }).FaceDetector;
  if (!FD) return false;
  try {
    const faces = await new FD({ fastMode: true, maxDetectedFaces: 1 }).detect(canvas);
    return faces.length > 0;
  } catch {
    return false;
  }
}

export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  if (!file.type.startsWith("image/") || file.size > MAX_INPUT_BYTES) throw new Error("photo_invalid");
  const img = await decode(file);
  const w = "naturalWidth" in img ? img.naturalWidth : img.width;
  const h = "naturalHeight" in img ? img.naturalHeight : img.height;
  if (!w || !h) throw new Error("photo_invalid");
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("photo_invalid");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  if ("close" in img) img.close();
  const faceDetected = await detectFaces(canvas);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
  if (!blob || blob.size > 2 * 1024 * 1024) throw new Error("photo_too_large");
  return { blob, url: URL.createObjectURL(blob), faceDetected };
}
