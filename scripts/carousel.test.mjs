import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { EMPTY_CAROUSEL, CAROUSEL_FORMATS, layoutCarousel, moveCarouselFrame, drawCarouselSlide } from '../utils/carousel.ts';
import { CarouselDraftStore, validateCarousel } from '../utils/carouselDraft.ts';
import { DEFAULT_EDITS } from '../utils/photoEdits.ts';
import { createZip } from '../utils/zip.ts';

const photo = n => ({ id: `photo-${n}`, width: n % 2 ? 1600 : 1000, height: n % 2 ? 1000 : 1500, file: new File(['test'], `${n}.png`, { type: 'image/png' }), previewUrl: `blob:test-${n}` });
for (const count of [1, 2, 3, 4, 9, 20]) {
  const photos = Array.from({ length: count }, (_, i) => photo(i));
  for (const layout of ['flow', 'rows', 'focus']) {
    const frames = layoutCarousel(photos, layout);
    assert.equal(frames.length, count);
    assert.equal(new Set(frames.map(f => f.photoId)).size, count, 'each source photo appears exactly once');
    assert.ok(Math.abs(frames.reduce((area, f) => area + f.width * f.height, 0) - 1) < 1e-10, 'layouts fill the panorama without blank regions');
    for (let i = 0; i < frames.length; i++) for (let j = i + 1; j < frames.length; j++) {
      const a = frames[i], b = frames[j];
      const overlap = Math.max(0, Math.min(a.x+a.width, b.x+b.width)-Math.max(a.x,b.x)) * Math.max(0, Math.min(a.y+a.height, b.y+b.height)-Math.max(a.y,b.y));
      assert.ok(overlap < 1e-12, 'generated frames must not overlap');
    }
    for (const slides of [1, 20]) validateCarousel({ ...EMPTY_CAROUSEL, photos, frames, layout, slides });
  }
}
const frame = { id: 'one', photoId: 'photo-1', x: .1, y: .2, width: .4, height: .5, edits: { ...DEFAULT_EDITS } };
assert.deepEqual(moveCarouselFrame(frame, 5, -4), { ...frame, x: .6, y: 0 });
const photos = [photo(1)];
const doc = { ...EMPTY_CAROUSEL, slides: 3, photos, frames: layoutCarousel(photos, 'flow') };
for (const format of CAROUSEL_FORMATS) {
  const makeCanvas = () => {
    const calls = [];
    const ctx = new Proxy({}, { get: (_, key) => (...args) => calls.push([key, ...args]) });
    return { calls, canvas: { getContext: () => ctx } };
  };
  const first = makeCanvas(), second = makeCanvas();
  const image = { naturalWidth: 1600, naturalHeight: 1000 };
  drawCarouselSlide(first.canvas, { ...doc, format: format.id }, new Map([[photos[0].id, image]]), 0);
  drawCarouselSlide(second.canvas, { ...doc, format: format.id }, new Map([[photos[0].id, image]]), 1);
  assert.equal(first.canvas.width, 1080); assert.equal(first.canvas.height, format.height);
  const firstTransforms = first.calls.filter(c => c[0] === 'translate');
  const secondTransforms = second.calls.filter(c => c[0] === 'translate');
  assert.deepEqual(secondTransforms[0], ['translate', -1080, 0]);
  assert.deepEqual(firstTransforms.slice(1), secondTransforms.slice(1), 'photo transforms must be global and identical on both sides of a seam');
  assert.deepEqual(first.calls.filter(c => c[0] === 'drawImage'), second.calls.filter(c => c[0] === 'drawImage'));
}
for (const invalid of [{ slides: 0 }, { slides: 21 }, { format: 'unknown' }, { background: 'url(https://example.com)' }, { frames: [{ ...frame, x: NaN }] }]) {
  assert.throws(() => validateCarousel({ ...doc, ...invalid }));
}

// Parse the ZIP directory and check its CRC with Node's independent implementation.
const zip = Buffer.from(await createZip([
  { name: '01.jpg', data: new Uint8Array([0, 255, 12, 34]) },
  { name: '02-été.png', data: new TextEncoder().encode('image-data') },
]).arrayBuffer());
const end = zip.length - 22;
assert.equal(zip.readUInt32LE(end), 0x06054b50);
assert.equal(zip.readUInt16LE(end + 10), 2);
let directory = zip.readUInt32LE(end + 16);
const extracted = new Map();
for (let i = 0; i < 2; i++) {
  assert.equal(zip.readUInt32LE(directory), 0x02014b50);
  const nameLength = zip.readUInt16LE(directory + 28);
  const name = zip.subarray(directory + 46, directory + 46 + nameLength).toString('utf8');
  const local = zip.readUInt32LE(directory + 42);
  assert.equal(zip.readUInt32LE(local), 0x04034b50);
  assert.equal(zip.readUInt16LE(local + 8), 0, 'images use STORE, not a second compression pass');
  const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
  const bytes = zip.subarray(start, start + zip.readUInt32LE(directory + 24));
  assert.equal(crc32(bytes), zip.readUInt32LE(directory + 16));
  extracted.set(name, bytes);
  directory += 46 + nameLength + zip.readUInt16LE(directory + 30) + zip.readUInt16LE(directory + 32);
}
assert.deepEqual([...extracted.keys()], ['01.jpg', '02-été.png']);
assert.deepEqual(extracted.get('01.jpg'), Buffer.from([0, 255, 12, 34]));
assert.equal(extracted.get('02-été.png').toString(), 'image-data');

function database(record) {
  const db = { record, assets: new Map() };
  db.transaction = () => {
    let aborted = false, staged = db.record;
    const assets = new Map(db.assets);
    const tx = { error: null, objectStore(name) { return {
      get() { const req = {}; queueMicrotask(() => { req.result = db.record; req.onsuccess(); queueMicrotask(() => { if (!aborted) { db.record=staged; db.assets=assets; tx.oncomplete(); } }); }); return req; },
      put(value) { if (name === 'draft') staged = value; else assets.set(value.id, value.file); },
      delete(id) { assets.delete(id); },
    }; }, abort() { aborted = true; queueMicrotask(() => tx.onabort()); } };
    return tx;
  };
  return db;
}
const db = database(undefined), store = new CarouselDraftStore(db);
await store.save(doc);
assert.equal(db.assets.size, 1); assert.equal(db.record.revision, 1);
const otherRecord = { ...db.record, revision: 2 };
db.record = otherRecord;
await assert.rejects(store.save(EMPTY_CAROUSEL), /Another window/);
assert.equal(db.record, otherRecord, 'a stale tab cannot erase a newer carousel');
assert.equal(db.assets.size, 1, 'a refused write leaves saved photo assets intact');
const future = database({ version: 99, revision: 0, document: null });
await assert.rejects(new CarouselDraftStore(future).save(doc), /Another window/);
assert.equal(future.record.version, 99, 'unknown storage versions remain untouched');
console.log('carousel geometry, seam transforms, ZIP integrity and storage-conflict tests passed');
