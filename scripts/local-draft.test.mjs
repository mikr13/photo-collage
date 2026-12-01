import assert from 'node:assert/strict';
import { LocalDraftStore, DraftConflictError, DraftFormatError } from '../utils/localDraft.ts';

// Minimal transactional adapter for the deletion guard. Browser checks cover
// real IndexedDB, image blobs, cold restarts, and restoration lifecycle events.
function database(initial) {
  const db = { record: initial, removed: [] };
  db.transaction = () => {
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
          put(value) { if (name === 'draft') staged = value; },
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
