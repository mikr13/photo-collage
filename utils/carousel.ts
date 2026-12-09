import type { PhotoData } from '@/types/photo';
import { DEFAULT_EDITS, basePhotoDimensions, clampOffsets, editsToCssFilter, effectivePhotoScale, type PhotoEdits } from './photoEdits';
import { createZip } from './zip';

export const CAROUSEL_FORMATS = [
  { id: 'portrait', name: 'Portrait', label: '4:5', width: 1080, height: 1350 },
  { id: 'square', name: 'Square', label: '1:1', width: 1080, height: 1080 },
  { id: 'story', name: 'Story', label: '9:16', width: 1080, height: 1920 },
  { id: 'landscape', name: 'Landscape', label: '1.91:1', width: 1080, height: 566 },
] as const;
export type CarouselFormat = typeof CAROUSEL_FORMATS[number]['id'];
export type CarouselLayout = 'flow' | 'rows' | 'focus';
export interface CarouselPhoto extends PhotoData { id: string; width: number; height: number }
// Geometry is relative to the entire panorama, never to an individual slide.
export interface CarouselFrame {
  id: string; photoId: string; x: number; y: number; width: number; height: number; edits: PhotoEdits;
}
export interface CarouselDocument {
  name: string; format: CarouselFormat; slides: number; layout: CarouselLayout;
  background: string; gap: number; photos: CarouselPhoto[]; frames: CarouselFrame[];
}
export type CarouselSettings = Omit<CarouselDocument, 'photos'>;
export type OutputMode = 'collage' | 'carousel';

export function fitCarouselToPhotos(settings: CarouselSettings, photos: CarouselPhoto[]): CarouselSettings {
  const byId = new Map(photos.map(p => [p.id, p]));
  const ordered: CarouselPhoto[] = [];
  for (const frame of settings.frames) {
    const existing = byId.get(frame.photoId);
    if (existing) { ordered.push(existing); byId.delete(existing.id); }
  }
  const frames = layoutCarousel([...ordered, ...byId.values()], settings.layout);
  const edits = new Map(settings.frames.map(frame => [frame.photoId, frame.edits]));
  return { ...settings, frames: frames.map(frame => ({ ...frame, edits: edits.get(frame.photoId) ?? frame.edits })) };
}

export const EMPTY_CAROUSEL_SETTINGS: CarouselSettings = {
  name: 'My carousel', format: 'portrait', slides: 3, layout: 'flow',
  background: '#f5f1e9', gap: 0, frames: [],
};
export const EMPTY_CAROUSEL: CarouselDocument = { ...EMPTY_CAROUSEL_SETTINGS, photos: [] };
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
export const carouselFormat = (id: CarouselFormat) => CAROUSEL_FORMATS.find(f => f.id === id)!;

export function layoutCarousel(photos: CarouselPhoto[], layout: CarouselLayout): CarouselFrame[] {
  const frames: CarouselFrame[] = [];
  const row = (items: CarouselPhoto[], x: number, y: number, width: number, height: number) => {
    const weights = items.map(p => clamp(p.width / p.height, .5, 2));
    const total = weights.reduce((a, b) => a + b, 0);
    let position = x;
    items.forEach((photo, index) => {
      const w = index === items.length - 1 ? x + width - position : width * weights[index] / total;
      frames.push({ id: photo.id, photoId: photo.id, x: position, y, width: w, height, edits: { ...DEFAULT_EDITS } });
      position += w;
    });
  };
  if (layout === 'rows' && photos.length > 1) {
    const split = Math.ceil(photos.length / 2);
    row(photos.slice(0, split), 0, 0, 1, .5);
    row(photos.slice(split), 0, .5, 1, .5);
  } else if (layout === 'focus' && photos.length > 2) {
    row(photos.slice(0, 1), 0, 0, .43, 1);
    const split = 1 + Math.ceil((photos.length - 1) / 2);
    row(photos.slice(1, split), .43, 0, .57, .5);
    row(photos.slice(split), .43, .5, .57, .5);
  } else row(photos, 0, 0, 1, 1);
  return frames;
}

export function moveCarouselFrame(frame: CarouselFrame, x: number, y: number): CarouselFrame {
  return { ...frame, x: clamp(x, 0, 1 - frame.width), y: clamp(y, 0, 1 - frame.height) };
}

export async function loadCarouselImages(photos: CarouselPhoto[]) {
  return new Map(await Promise.all(photos.map(photo => new Promise<[string, HTMLImageElement]>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve([photo.id, image]);
    image.onerror = () => reject(new Error('A photo could not be opened. Try adding it again.'));
    image.src = photo.previewUrl;
  }))));
}

/** Render only a single slide. Every slice uses the SAME global photo transform,
 * so crop/filter/rotation continue exactly at a seam without a huge canvas. */
export function drawCarouselSlide(
  canvas: HTMLCanvasElement, doc: CarouselDocument, images: Map<string, HTMLImageElement>, index: number, width = 1080,
) {
  const format = carouselFormat(doc.format);
  canvas.width = width;
  canvas.height = Math.round(width * format.height / format.width);
  const ctx = canvas.getContext('2d', { colorSpace: 'srgb' });
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  const totalWidth = width * doc.slides;
  ctx.fillStyle = doc.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(-index * width, 0);
  for (const frame of doc.frames) {
    const img = images.get(frame.photoId);
    if (!img) throw new Error('Wait for your photos to finish loading.');
    const gap = doc.gap * width / 1080;
    const x = frame.x * totalWidth + gap / 2;
    const y = frame.y * canvas.height + gap / 2;
    const w = Math.max(1, frame.width * totalWidth - gap);
    const h = Math.max(1, frame.height * canvas.height - gap);
    if (x > (index + 1) * width || x + w < index * width) continue;
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.filter = editsToCssFilter(frame.edits) || 'none';
    const aspect = img.naturalWidth / img.naturalHeight;
    const base = basePhotoDimensions(aspect, w, h, frame.edits.fitMode);
    const offset = clampOffsets(frame.edits, aspect, w, h);
    ctx.translate(x + w / 2 + offset.offsetX / 100 * w, y + h / 2 + offset.offsetY / 100 * h);
    const scale = effectivePhotoScale(frame.edits, aspect, w, h);
    ctx.scale(scale, scale); ctx.rotate(frame.edits.rotation * Math.PI / 180);
    ctx.drawImage(img, -base.width / 2, -base.height / 2, base.width, base.height);
    ctx.restore();
  }
  ctx.restore();
}

function encode(canvas: HTMLCanvasElement, format: 'jpeg' | 'png', quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not export this slide.')), `image/${format}`, quality));
}

export async function exportCarousel(doc: CarouselDocument, format: 'jpeg' | 'png', progress: (n: number) => void) {
  const images = await loadCarouselImages(doc.photos);
  const canvas = document.createElement('canvas');
  const files: { name: string; data: Uint8Array }[] = [];
  try {
    for (let i = 0; i < doc.slides; i++) {
      drawCarouselSlide(canvas, doc, images, i);
      let quality = .94;
      let blob = await encode(canvas, format, quality);
      while (format === 'jpeg' && blob.size > 8 * 1024 * 1024 && quality > .5) {
        quality -= .08; blob = await encode(canvas, format, quality);
      }
      if (blob.size > 8 * 1024 * 1024) throw new Error('A slide exceeds 8 MB. Try JPEG or simplify this slide.');
      files.push({ name: `${String(i + 1).padStart(2, '0')}.${format === 'jpeg' ? 'jpg' : 'png'}`, data: new Uint8Array(await blob.arrayBuffer()) });
      progress(i + 1);
      // Yield between slices so mobile browsers can paint the progress indicator.
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    return createZip(files);
  } finally { canvas.width = 0; canvas.height = 0; }
}
