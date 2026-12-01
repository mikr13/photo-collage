'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { DraftConflictError, LocalDraftStore, type DraftState } from '@/utils/localDraft';

const sameDraft = (left: DraftState, right: DraftState | null) => !!right
  && (Object.keys(left) as (keyof DraftState)[]).every((key) => left[key] === right[key]);

export function useLocalDraft(state: DraftState, onRestore: (draft: DraftState) => void) {
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState<DraftState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const client = useRef<LocalDraftStore | null>(null);
  const latest = useRef(state);
  const mounted = useRef(false);
  const writable = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<{ state: DraftState; promise: Promise<void> } | null>(null);
  const committed = useRef<DraftState | null>(null);

  useEffect(() => { latest.current = state; }, [state]);

  const flush = useCallback((): Promise<void> => {
    if (timer.current) clearTimeout(timer.current);
    if (!writable.current || !client.current) return Promise.resolve();
    const value = latest.current;
    if (!pending.current && sameDraft(value, committed.current)) {
      if (mounted.current) { setSaved(value); setError(null); }
      return Promise.resolve();
    }
    if (pending.current?.state === value) return pending.current.promise;
    const promise = client.current.save(value).then(() => {
      committed.current = value;
      if (mounted.current) { setSaved(value); setError(null); }
    }).catch((failure: unknown) => {
      const conflict = failure instanceof DraftConflictError;
      if (conflict) writable.current = false;
      if (mounted.current) {
        setBlocked(conflict);
        setError(conflict
          ? 'Another window saved this collage. This window has stopped autosaving to avoid overwriting it. Export your work before reloading.'
          : 'Your latest changes could not be saved on this device. Storage may be full or unavailable. Export your collage as a backup, free some space, then retry.');
      }
    }).finally(() => { if (pending.current?.state === value) pending.current = null; });
    pending.current = { state: value, promise };
    return promise;
  }, []);

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    LocalDraftStore.open().then(async (store) => {
      let draft: DraftState | null;
      try { draft = await store.load(); } catch (error) { store.close(); throw error; }
      if (cancelled) {
        draft?.photos.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
        if (draft?.style.backgroundImage) URL.revokeObjectURL(draft.style.backgroundImage.photo.previewUrl);
        store.close();
        return;
      }
      client.current = store;
      committed.current = draft ?? latest.current;
      writable.current = true;
      if (draft) onRestore(draft);
      setReady(true);
    }).catch(() => {
      if (!cancelled) {
        setError('The saved collage could not be opened. It has been left untouched. Local autosave is unavailable; you can still create and export a collage.');
        setBlocked(true);
        setReady(true);
      }
    });
    return () => {
      cancelled = true;
      mounted.current = false;
      void flush();
      client.current?.close();
    };
  }, [onRestore, flush]);

  useEffect(() => {
    if (!ready || !writable.current) return;
    timer.current = setTimeout(() => void flush(), 350);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [state, ready, flush]);

  useEffect(() => {
    const hidden = () => { if (document.visibilityState === 'hidden') void flush(); };
    const leaving = () => void flush();
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', leaving);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', leaving);
    };
  }, [flush]);

  return { ready, error, blocked, retry: flush, saving: ready && !error && saved !== state };
}
