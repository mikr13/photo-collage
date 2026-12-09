'use client';

import { useCallback, useState } from 'react';
import { EMPTY_CAROUSEL_SETTINGS, type CarouselSettings } from '@/utils/carousel';

interface History {
  present: CarouselSettings;
  past: CarouselSettings[];
  future: CarouselSettings[];
}

export function useCarouselHistory() {
  const [history, setHistory] = useState<History>({ present: EMPTY_CAROUSEL_SETTINGS, past: [], future: [] });
  const change = (next: CarouselSettings, checkpoint = true) => {
    setHistory(current => ({
      present: next,
      past: checkpoint ? [...current.past.slice(-29), current.present] : current.past,
      future: checkpoint ? [] : current.future,
    }));
  };
  // Changes to the photo library invalidate frames in the older snapshots.
  const reset = useCallback((present: CarouselSettings) => setHistory({ present, past: [], future: [] }), []);
  const undo = () => setHistory(current => {
    const previous = current.past.at(-1);
    if (!previous) return current;
    return { present: { ...previous, name: current.present.name }, past: current.past.slice(0, -1), future: [...current.future, current.present] };
  });
  const redo = () => setHistory(current => {
    const next = current.future.at(-1);
    if (!next) return current;
    return { present: { ...next, name: current.present.name }, past: [...current.past, current.present], future: current.future.slice(0, -1) };
  });
  return { settings: history.present, change, reset, undo, redo, canUndo: !!history.past.length, canRedo: !!history.future.length };
}
