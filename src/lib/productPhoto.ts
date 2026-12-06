/** Resize a product photo in the browser before it is stored. */

export const PHOTO_MAX_BYTES = 15 * 1024 * 1024;
export const PHOTO_MIN_EDGE = 800;
export const PHOTO_FULL_EDGE = 1600;
export const PHOTO_THUMB_EDGE = 600;
export const PHOTO_QUALITY = 0.82;

export function fittedSize(width: number, height: number, longEdge: number): { width: number; height: number } {
  const edge = Math.max(width, height);
  if (edge <= longEdge) return { width, height };
  const scale = longEdge / edge;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function photoSizeError(fileSize: number, width: number, height: number): string | null {
  if (fileSize > PHOTO_MAX_BYTES) return 'Photo must be 15 MB or smaller.';
  if (Math.max(width, height) < PHOTO_MIN_EDGE) return 'Photo must be at least 800 px on the long edge.';
  return null;
}

type Drawable = CanvasImageSource & { width: number; height: number };

export async function resizeToWebp(image: Drawable, longEdge: number, quality = PHOTO_QUALITY): Promise<Blob> {
  const size = fittedSize(image.width, image.height, longEdge);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not resize that photo.');
  context.drawImage(image, 0, 0, size.width, size.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((next) => resolve(next), 'image/webp', quality));
  if (!blob || blob.type !== 'image/webp') throw new Error('Could not resize that photo.');
  return blob;
}

export function mediaPublicUrl(supabaseUrl: string, storagePath: string): string {
  return `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/public/product-media/${storagePath}`;
}
