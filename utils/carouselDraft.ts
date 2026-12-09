import { CAROUSEL_FORMATS, type CarouselDocument, type CarouselPhoto } from './carousel';
import { FILTER_OPTIONS } from './photoEdits';

type StoredDocument = Omit<CarouselDocument, 'photos'> & { photos: Omit<CarouselPhoto, 'file' | 'previewUrl'>[] };
interface RecordData { version: 1; revision: number; document: StoredDocument }
interface Asset { id: string; file: File }
const validNumber = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new Error('The saved carousel could not be opened. It has been left untouched.');
}

export function validateCarousel(doc: StoredDocument) {
  requireValid(doc && typeof doc.name === 'string' && doc.name.length <= 80
    && CAROUSEL_FORMATS.some(f => f.id === doc.format)
    && Number.isInteger(doc.slides) && validNumber(doc.slides, 1, 20)
    && ['flow', 'rows', 'focus'].includes(doc.layout)
    && /^#[0-9a-f]{6}$/i.test(doc.background) && validNumber(doc.gap, 0, 40)
    && Array.isArray(doc.photos) && doc.photos.length <= 20
    && doc.photos.every(p => p && typeof p.id === 'string' && validNumber(p.width, 1, 100000) && validNumber(p.height, 1, 100000))
    && new Set(doc.photos.map(p => p.id)).size === doc.photos.length
    && Array.isArray(doc.frames) && doc.frames.length <= 20);
  const ids = new Set(doc.photos.map(p => p.id));
  requireValid(doc.frames.length === doc.photos.length && new Set(doc.frames.map(f => f.id)).size === doc.frames.length);
  for (const f of doc.frames) {
    const e = f.edits;
    requireValid(typeof f.id === 'string' && ids.has(f.photoId)
      && validNumber(f.x, 0, 1) && validNumber(f.y, 0, 1)
      && validNumber(f.width, .001, 1) && validNumber(f.height, .001, 1)
      && f.x + f.width <= 1.000001 && f.y + f.height <= 1.000001
      && e && ['cover', 'contain'].includes(e.fitMode)
      && FILTER_OPTIONS.some(filter => filter.id === e.filter)
      && validNumber(e.scale, 1, 3) && validNumber(e.rotation, -180, 180)
      && validNumber(e.offsetX, -1000, 1000) && validNumber(e.offsetY, -1000, 1000)
      && validNumber(e.brightness, .5, 1.5) && validNumber(e.contrast, .5, 1.5)
      && validNumber(e.saturation, 0, 2) && validNumber(e.blur, 0, 6));
  }
}

/** A separate database keeps the existing collage draft and legacy writers isolated. */
export class CarouselDraftStore {
  private revision = 0;
  private knownAssets = new Set<string>();
  private queue: Promise<unknown> = Promise.resolve();
  private constructor(private db: IDBDatabase) {}
  static open(): Promise<CarouselDraftStore> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('photo-collage-carousel', 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('draft');
        request.result.createObjectStore('assets', { keyPath: 'id' });
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Carousel storage is open in another window.'));
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(new CarouselDraftStore(request.result));
      };
    });
  }
  async load(): Promise<CarouselDocument | null> {
    const { record, assets } = await new Promise<{ record?: RecordData; assets: Asset[] }>((resolve, reject) => {
      const tx = this.db.transaction(['draft', 'assets'], 'readonly');
      const record = tx.objectStore('draft').get('current');
      const assets = tx.objectStore('assets').getAll();
      tx.oncomplete = () => resolve({ record: record.result, assets: assets.result });
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
    if (!record) return null;
    requireValid(record.version === 1 && Number.isSafeInteger(record.revision) && record.revision >= 0);
    validateCarousel(record.document);
    const byId = new Map(assets.map(a => [a.id, a.file]));
    for (const p of record.document.photos) {
      const file = byId.get(p.id);
      requireValid(file instanceof Blob && file.type.startsWith('image/') && file.size > 0 && file.size <= 25 * 1024 * 1024);
    }
    this.revision = record.revision;
    this.knownAssets = new Set(record.document.photos.map(p => p.id));
    return { ...record.document, photos: record.document.photos.map(p => {
      const file = byId.get(p.id)!;
      return { ...p, file, previewUrl: URL.createObjectURL(file) };
    }) };
  }
  save(doc: CarouselDocument): Promise<void> {
    const task = this.queue.then(() => this.commit(doc));
    this.queue = task.catch(() => {});
    return task;
  }
  close() { void this.queue.then(() => this.db.close()); }
  private commit(doc: CarouselDocument): Promise<void> {
    const stored: StoredDocument = { ...doc, photos: doc.photos.map(({ id, width, height }) => ({ id, width, height })) };
    validateCarousel(stored);
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(['draft', 'assets'], 'readwrite', { durability: 'strict' });
      const request = tx.objectStore('draft').get('current');
      let failure: Error | null = null;
      request.onsuccess = () => {
        if ((request.result?.revision ?? 0) !== this.revision || (request.result && request.result.version !== 1)) {
          failure = new Error('Another window changed this carousel. Export your work before reloading; this window has stopped autosaving.');
          tx.abort(); return;
        }
        doc.photos.filter(p => !this.knownAssets.has(p.id)).forEach(p => tx.objectStore('assets').put({ id: p.id, file: p.file }));
        const nextIds = new Set(doc.photos.map(p => p.id));
        this.knownAssets.forEach(id => { if (!nextIds.has(id)) tx.objectStore('assets').delete(id); });
        tx.objectStore('draft').put({ version: 1, revision: this.revision + 1, document: stored } satisfies RecordData, 'current');
      };
      tx.oncomplete = () => { this.revision++; this.knownAssets = new Set(doc.photos.map(p => p.id)); resolve(); };
      tx.onerror = tx.onabort = () => reject(failure ?? new Error('Changes could not be saved on this device. Storage may be full. Export a backup, then retry.'));
    });
  }
}
