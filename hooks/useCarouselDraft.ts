'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { EMPTY_CAROUSEL, type CarouselDocument } from '@/utils/carousel';
import { CarouselDraftStore } from '@/utils/carouselDraft';

export function useCarouselDraft() {
  const [doc, setDoc] = useState<CarouselDocument>(EMPTY_CAROUSEL);
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState<CarouselDocument>(EMPTY_CAROUSEL);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const store = useRef<CarouselDraftStore | null>(null);
  const latest = useRef(doc);
  const committed = useRef(doc);
  const writable = useRef(false);
  const mounted = useRef(false);
  const pending = useRef<{ doc: CarouselDocument; promise: Promise<void> } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { latest.current = doc; }, [doc]);
  const save = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    const value = latest.current;
    if (!writable.current || !store.current || value === committed.current) return Promise.resolve();
    if (pending.current?.doc === value) return pending.current.promise;
    const promise = store.current.save(value).then(() => {
      committed.current = value;
      if (mounted.current) { setSaved(value); setError(null); }
    }).catch((e: Error) => {
      if (e.message.startsWith('Another window')) { writable.current = false; if (mounted.current) setBlocked(true); }
      if (mounted.current) setError(e.message);
    }).finally(() => { if (pending.current?.doc === value) pending.current = null; });
    pending.current = { doc: value, promise };
    return promise;
  }, []);
  useEffect(() => {
    let cancelled = false;
    mounted.current = true;
    CarouselDraftStore.open().then(async client => {
      let restored: CarouselDocument | null;
      try { restored = await client.load(); } catch (e) { client.close(); throw e; }
      if (cancelled) { restored?.photos.forEach(p => URL.revokeObjectURL(p.previewUrl)); client.close(); return; }
      store.current = client;
      const initial = restored ?? EMPTY_CAROUSEL;
      committed.current = initial;
      setDoc(initial); setSaved(initial); setReady(true);
    }).catch((e: Error) => {
      if (!cancelled) { setError(e.message || 'Local autosave is unavailable. You can still create and export a carousel.'); setBlocked(true); setReady(true); }
    });
    return () => { cancelled = true; mounted.current = false; void save(); store.current?.close(); writable.current = false; };
  }, [save]);
  useEffect(() => {
    if (!ready || blocked || !store.current) return;
    // Wait until restoration has committed before any lifecycle event can save.
    if (!writable.current && doc === committed.current) writable.current = true;
    if (!writable.current) return;
    timer.current = setTimeout(() => void save(), 400);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [doc, ready, blocked, save]);
  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') void save(); };
    const leaving = () => void save();
    document.addEventListener('visibilitychange', hidden); window.addEventListener('pagehide', leaving);
    return () => { document.removeEventListener('visibilitychange', hidden); window.removeEventListener('pagehide', leaving); };
  }, [save]);
  useEffect(() => () => latest.current.photos.forEach(p => URL.revokeObjectURL(p.previewUrl)), []);
  return { doc, setDoc, ready, saving: ready && !error && doc !== saved, error, blocked, save };
}
