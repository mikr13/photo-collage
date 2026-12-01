import type { PhotoData } from '@/types/photo';
import { DEFAULT_EDITS, DEFAULT_STYLE, FILTER_OPTIONS, type PhotoEdits, type CollageStyle } from './photoEdits';
import { TEMPLATES } from './templates';
import { DEFAULT_EXPORT_OPTIONS, DEFAULT_COMPARISON_LABELS, type ExportOptions, type ComparisonLabels } from './collageGenerator';
import { getWorkflowConfig } from './workflows';

export interface DraftState {
  phase: 'home' | 'selection' | 'editor';
  workflowSlug: string;
  photos: PhotoData[];
  templateId: string;
  assignments: Map<string, number>;
  edits: Map<string, PhotoEdits>;
  selectedSlot: string | null;
  style: CollageStyle;
  aspectRatio: number | null;
  exportOptions: ExportOptions;
  labels: ComparisonLabels;
}

interface StoredDraft extends Omit<DraftState, 'photos' | 'assignments' | 'edits' | 'style'> {
  photos: string[];
  assignments: [string, number][];
  edits: [string, PhotoEdits][];
  style: Omit<CollageStyle, 'backgroundImage'> & { backgroundImage?: { assetId: string; edits: PhotoEdits } };
}
interface RecordData { version: 1; revision: number; draft: StoredDraft | null }
interface Asset { id: string; blob: Blob; name: string; lastModified: number }

export class DraftConflictError extends Error {}
export class DraftFormatError extends Error {}

function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new DraftFormatError('The saved collage format is not supported.');
}
const inRange = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

function validateEdits(value: PhotoEdits): PhotoEdits {
  requireValid(value && ['cover', 'contain'].includes(value.fitMode)
    && FILTER_OPTIONS.some((filter) => filter.id === value.filter)
    && inRange(value.scale, 1, 3) && inRange(value.rotation, -180, 180)
    && inRange(value.offsetX, -1000, 1000) && inRange(value.offsetY, -1000, 1000)
    && inRange(value.brightness, .5, 1.5) && inRange(value.contrast, .5, 1.5)
    && inRange(value.saturation, 0, 2) && inRange(value.blur, 0, 6));
  return { ...DEFAULT_EDITS, ...value };
}

function assetIds(draft: StoredDraft | null): string[] {
  return draft ? [...draft.photos, ...(draft.style.backgroundImage ? [draft.style.backgroundImage.assetId] : [])] : [];
}

// One transaction commits metadata and new image blobs together. Existing blobs
// are reused across edits, so dragging a photo does not rewrite every image.
export class LocalDraftStore {
  private db: IDBDatabase;
  private revision = 0;
  private knownAssets = new Set<string>();
  private ids = new WeakMap<Blob, string>();
  private queue: Promise<unknown> = Promise.resolve();

  private constructor(db: IDBDatabase) { this.db = db; }

  static open(): Promise<LocalDraftStore> {
    return new Promise((resolve, reject) => {
      // Bump the database version to retire connections from the initial
      // autosave release; those clients must not write during restoration.
      const request = indexedDB.open('photo-collage-local', 2);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('draft')) request.result.createObjectStore('draft');
        if (!request.result.objectStoreNames.contains('assets')) request.result.createObjectStore('assets', { keyPath: 'id' });
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Local storage is busy in another window.'));
      request.onsuccess = () => {
        request.result.onversionchange = () => request.result.close();
        resolve(new LocalDraftStore(request.result));
      };
    });
  }

  async load(): Promise<DraftState | null> {
    const { record, assets } = await new Promise<{ record?: RecordData; assets: Asset[] }>((resolve, reject) => {
      const tx = this.db.transaction(['draft', 'assets'], 'readonly');
      const draft = tx.objectStore('draft').get('current');
      const assets = tx.objectStore('assets').getAll();
      tx.oncomplete = () => resolve({ record: draft.result, assets: assets.result });
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
    if (!record) return null;
    requireValid(record.version === 1 && Number.isSafeInteger(record.revision) && record.revision >= 0);
    this.revision = record.revision;
    if (!record.draft) return null;
    const value = record.draft;
    const template = TEMPLATES.find((candidate) => candidate.id === value.templateId);
    requireValid(template && ['home', 'selection', 'editor'].includes(value.phase)
      && typeof value.workflowSlug === 'string'
      && getWorkflowConfig(value.workflowSlug).slug === value.workflowSlug
      && Array.isArray(value.photos) && value.photos.length > 0 && value.photos.length <= 9
      && new Set(value.photos).size === value.photos.length
      && (value.phase !== 'editor' || template.slots.length === value.photos.length)
      && (value.aspectRatio === null || inRange(value.aspectRatio, .1, 10)));
    const slots = new Set(template.slots.map((slot) => slot.id));
    requireValid(Array.isArray(value.assignments) && value.assignments.length <= 9
      && value.assignments.every(([id, index]) => slots.has(id) && Number.isInteger(index) && index >= 0 && index < value.photos.length)
      && new Set(value.assignments.map(([id]) => id)).size === value.assignments.length
      && (value.phase !== 'editor' || value.assignments.length === template.slots.length)
      && Array.isArray(value.edits) && value.edits.length <= 9 && value.edits.every(([id]) => slots.has(id))
      && (value.selectedSlot === null || slots.has(value.selectedSlot)));
    const style = value.style;
    requireValid(style && /^#[0-9a-f]{6}$/i.test(style.background)
      && inRange(style.gap, 0, 24) && inRange(style.cornerRadius, 0, 32)
      && inRange(style.outerCornerRadius ?? style.cornerRadius, 0, 64) && inRange(style.padding, 0, 40));
    requireValid(value.exportOptions && ['png', 'jpeg'].includes(value.exportOptions.format)
      && [1080, 2000, 4000].includes(value.exportOptions.width)
      && value.labels && typeof value.labels.enabled === 'boolean'
      && typeof value.labels.left === 'string' && value.labels.left.length <= 24
      && typeof value.labels.right === 'string' && value.labels.right.length <= 24);
    const edits = new Map(value.edits.map(([id, edit]) => [id, validateEdits(edit)]));
    if (style.backgroundImage) validateEdits(style.backgroundImage.edits);
    const byId = new Map(assets.map((asset) => [asset.id, asset]));
    for (const id of assetIds(value)) {
      const asset = byId.get(id);
      requireValid(asset && asset.blob instanceof Blob && asset.blob.type.startsWith('image/')
        && asset.blob.size > 0 && asset.blob.size <= 25 * 1024 * 1024 && typeof asset.name === 'string');
    }
    const photo = (id: string): PhotoData => {
      const asset = byId.get(id)!;
      const file = new File([asset.blob], asset.name, { type: asset.blob.type, lastModified: asset.lastModified });
      this.ids.set(file, id);
      return { file, previewUrl: URL.createObjectURL(file) };
    };
    this.knownAssets = new Set(assetIds(value));
    return {
      ...value, photos: value.photos.map(photo), assignments: new Map(value.assignments), edits,
      style: { ...DEFAULT_STYLE, ...style, outerCornerRadius: style.outerCornerRadius ?? style.cornerRadius,
        backgroundImage: style.backgroundImage ? { photo: photo(style.backgroundImage.assetId), edits: style.backgroundImage.edits } : undefined },
      exportOptions: { ...DEFAULT_EXPORT_OPTIONS, ...value.exportOptions }, labels: { ...DEFAULT_COMPARISON_LABELS, ...value.labels },
    };
  }

  save(state: DraftState | null, allowClear = false): Promise<void> {
    // Capture immutable references now; queue serialization inside the lock.
    const task = this.queue.then(() => this.commit(state, allowClear));
    this.queue = task.catch(() => {});
    return task;
  }

  close() { void this.queue.then(() => this.db.close()); }

  private commit(state: DraftState | null, allowClear: boolean): Promise<void> {
    const newAssets: Asset[] = [];
    const asset = (photo: PhotoData): string => {
      let id = this.ids.get(photo.file);
      if (!id) { id = crypto.randomUUID(); this.ids.set(photo.file, id); }
      if (!this.knownAssets.has(id)) newAssets.push({ id, blob: photo.file, name: photo.file.name, lastModified: photo.file.lastModified });
      return id;
    };
    const draft: StoredDraft | null = state && state.photos.length ? {
      ...state, photos: state.photos.map(asset), assignments: [...state.assignments], edits: [...state.edits],
      style: { ...state.style, backgroundImage: state.style.backgroundImage ? { assetId: asset(state.style.backgroundImage.photo), edits: state.style.backgroundImage.edits } : undefined },
    } : null;
    const nextAssets = new Set(assetIds(draft));
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(['draft', 'assets'], 'readwrite', { durability: 'strict' });
      const request = tx.objectStore('draft').get('current');
      let conflict = false;
      let changed = true;
      let failure: unknown;
      request.onsuccess = () => {
        if (request.result && request.result.version !== 1) { failure = new DraftFormatError('The saved format changed.'); tx.abort(); return; }
        if ((request.result?.revision ?? 0) !== this.revision) { conflict = true; tx.abort(); return; }
        if (!draft && request.result?.draft && !allowClear) {
          failure = new DraftFormatError('An empty startup state cannot erase a saved collage.');
          tx.abort();
          return;
        }
        if (!draft && !request.result?.draft) { changed = false; return; }
        try {
          newAssets.forEach((value) => tx.objectStore('assets').put(value));
          this.knownAssets.forEach((id) => { if (!nextAssets.has(id)) tx.objectStore('assets').delete(id); });
          tx.objectStore('draft').put({ version: 1, revision: this.revision + 1, draft } satisfies RecordData, 'current');
        } catch (error) { failure = error; tx.abort(); }
      };
      tx.oncomplete = () => { if (changed) this.revision += 1; this.knownAssets = nextAssets; resolve(); };
      tx.onerror = tx.onabort = () => reject(conflict ? new DraftConflictError('Another window saved this collage.') : failure ?? tx.error ?? new Error('Local save failed.'));
    });
  }
}
