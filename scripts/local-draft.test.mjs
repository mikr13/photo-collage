import assert from 'node:assert/strict';
import { DEFAULT_STYLE } from '../utils/photoEdits.ts';
import { EMPTY_CAROUSEL_SETTINGS, fitCarouselToPhotos } from '../utils/carousel.ts';
import { DEFAULT_EXPORT_OPTIONS, DEFAULT_COMPARISON_LABELS } from '../utils/collageGenerator.ts';
import { getDefaultTemplate } from '../utils/templates.ts';
import { LocalDraftStore, DraftConflictError, DraftFormatError } from '../utils/localDraft.ts';

// Minimal transactional adapter for the deletion guard. Browser checks cover
// real IndexedDB, image blobs, cold restarts, and restoration lifecycle events.
function database(initial) {
  const db = { record: initial, removed: [], assets: new Map(), writes: 0 };
  db.transaction = (_stores, mode) => {
    if (mode === 'readonly') {
      const tx = { objectStore: () => ({
        get: () => ({ result: db.record }),
        getAll: () => ({ result: [...db.assets.values()] }),
      }) };
      queueMicrotask(() => tx.oncomplete());
      return tx;
    }
    let aborted = false;
    let staged = db.record;
    const removed = [];
    const tx = {
      error: null,
      objectStore(name) {
        return {
          get() {
            const request = {};
            queueMicrotask(() => {
              request.result = db.record;
              request.onsuccess();
              queueMicrotask(() => {
                if (!aborted) {
                  db.record = staged;
                  db.removed.push(...removed);
                  tx.oncomplete();
                }
              });
            });
            return request;
          },
          put(value) { if (name === 'draft') staged = value; else { db.assets.set(value.id, value); db.writes++; } },
          delete(id) { removed.push(id); },
        };
      },
      abort() { aborted = true; queueMicrotask(() => tx.onabort()); },
    };
    return tx;
  };
  return db;
}

const original = { version: 1, revision: 0, draft: { photos: ['photo-1'] } };
const db = database(original);
const store = new LocalDraftStore(db);
await assert.rejects(store.save(null), DraftFormatError);
assert.equal(db.record, original, 'an empty startup snapshot must not erase an existing draft');
assert.deepEqual(db.removed, [], 'a refused empty save must not delete images');

await store.save(null, true);
assert.equal(db.record.draft, null, 'an explicit user deletion is allowed');
assert.equal(db.record.revision, 1, 'deletion leaves a revision tombstone');

const other = { version: 1, revision: 3, draft: { photos: ['other-window'] } };
const concurrent = database(other);
await assert.rejects(new LocalDraftStore(concurrent).save(null, true), DraftConflictError);
assert.equal(concurrent.record, other, 'a stale window must not erase another window’s draft');

const future = { version: 99, revision: 0, draft: { future: true } };
const unknown = database(future);
await assert.rejects(new LocalDraftStore(unknown).save(null, true), DraftFormatError);
assert.equal(unknown.record, future, 'unknown versions must remain untouched');

console.log('local draft deletion and revision guard tests passed');

// Persist a full photo tray through both output modes. Format switches must
// reference the same blobs and retain each canvas's independent settings.
const tray = Array.from({ length: 20 }, (_, i) => ({
  id: `shared-${i}`, width: 2400, height: 900, previewUrl: `blob:test-${i}`,
  file: new File(['pixels'], `${i}.png`, { type: 'image/png' }),
}));
const template = getDefaultTemplate(tray.length);
assert.equal(template.slots.length, 20);
const panorama = fitCarouselToPhotos({ ...EMPTY_CAROUSEL_SETTINGS, slides: 5 }, tray);
panorama.frames[0].edits.scale = 1.5;
const project = {
  photos: tray, mode: 'carousel', carousel: panorama, slideExportFormat: 'png',
  phase: 'editor', workflowSlug: '', templateId: template.id,
  assignments: new Map(template.slots.map((slot, i) => [slot.id, i])),
  edits: new Map(), selectedSlot: null, style: DEFAULT_STYLE, aspectRatio: 1,
  exportOptions: DEFAULT_EXPORT_OPTIONS, labels: DEFAULT_COMPARISON_LABELS,
};
const shared = database(null);
const writer = new LocalDraftStore(shared);
await writer.save(project);
await writer.save({ ...project, mode: 'collage' });
assert.equal(shared.writes, 20, 'switching format must not rewrite image blobs');
assert.equal(shared.record.draft.carousel.photos, undefined);
assert.ok(shared.assets.get(tray[0].id).bytes instanceof ArrayBuffer);
// A draft edited after an upgrade can contain both old Blob assets and new byte assets.
const { bytes, type, ...metadata } = shared.assets.get(tray[1].id);
shared.assets.set(tray[1].id, { ...metadata, blob: new Blob([bytes], { type }) });
const restored = await new LocalDraftStore(shared).load();
for (const [i, photo] of restored.photos.entries()) {
  assert.equal(photo.file.name, tray[i].file.name);
  assert.equal(photo.file.type, tray[i].file.type);
  assert.equal(photo.file.lastModified, tray[i].file.lastModified);
  assert.equal(await photo.file.text(), 'pixels');
}
assert.equal(restored.mode, 'collage');
assert.equal(restored.slideExportFormat, 'png');
assert.equal(restored.carousel.slides, 5);
assert.equal(restored.carousel.frames[0].edits.scale, 1.5);
assert.deepEqual(restored.photos.map(photo => photo.id), tray.map(photo => photo.id));
restored.photos.forEach(photo => URL.revokeObjectURL(photo.previewUrl));

// A pre-unification photo-selection draft may have no chosen layout yet.
const legacy = shared.record.draft;
shared.record.draft = { ...legacy, phase: 'selection', photos: [legacy.photos[0]],
  assignments: [], mode: undefined, carousel: undefined, slideExportFormat: undefined };
const single = await new LocalDraftStore(shared).load();
assert.equal(single.phase, 'editor');
assert.equal(single.assignments.size, 1);
assert.equal(single.carousel.frames[0].width, 1);
single.photos.forEach(photo => URL.revokeObjectURL(photo.previewUrl));
console.log('unified project round-trip, single-photo migration and asset reuse tests passed');
