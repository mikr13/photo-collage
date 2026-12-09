'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import imageCompression from 'browser-image-compression';
import { ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, Download, Grip, ImagePlus, Loader2, Minus, Move, Plus, Redo2, RotateCcw, ShieldCheck, Shuffle, Smartphone, Trash2, Undo2, X } from 'lucide-react';
import ThemeToggle from './ThemeToggle';
import { InspectorSection, SliderRow } from './editor/InspectorControls';
import { useCarouselDraft } from '@/hooks/useCarouselDraft';
import { CAROUSEL_FORMATS, EMPTY_CAROUSEL, carouselFormat, clamp, drawCarouselSlide, exportCarousel, layoutCarousel, loadCarouselImages, moveCarouselFrame, type CarouselDocument, type CarouselFrame, type CarouselLayout, type CarouselPhoto } from '@/utils/carousel';
import { DEFAULT_EDITS, FILTER_OPTIONS, type PhotoEdits } from '@/utils/photoEdits';

const LAYOUTS: { id: CarouselLayout; name: string; description: string }[] = [
  { id: 'flow', name: 'Panorama', description: 'One flowing photo ribbon' },
  { id: 'rows', name: 'Contact sheet', description: 'Two rows, more moments' },
  { id: 'focus', name: 'Main moment', description: 'A hero shot & the details' },
];

function Slide({ doc, images, index, width = 540 }: { doc: CarouselDocument; images: Map<string, HTMLImageElement>; index: number; width?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const format = carouselFormat(doc.format);
  useEffect(() => {
    if (canvas.current && images.size === doc.photos.length) drawCarouselSlide(canvas.current, doc, images, index, width);
  }, [doc, images, index, width]);
  return <canvas ref={canvas} width={width} height={Math.round(width * format.height / format.width)}
    className="block h-full w-full" role="img" aria-label={`Slide ${index + 1} of ${doc.slides}`} />;
}

function Preview({ doc, images, onClose }: { doc: CarouselDocument; images: Map<string, HTMLImageElement>; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const format = carouselFormat(doc.format);
  const go = (index: number) => rail.current?.scrollTo({ left: clamp(index, 0, doc.slides - 1) * rail.current.clientWidth, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} onCancel={onClose} onClose={onClose} className="carousel-preview" aria-label="Swipe preview"
    onKeyDown={e => { if (e.key === 'ArrowRight') { e.preventDefault(); go(current + 1); } if (e.key === 'ArrowLeft') { e.preventDefault(); go(current - 1); } }}>
    <div className="carousel-preview-header"><div><span className="carousel-eyebrow">Swipe preview</span><h2>{doc.name || 'My carousel'}</h2></div><button autoFocus className="carousel-icon" onClick={onClose} aria-label="Close preview"><X size={20} /></button></div>
    <div className="carousel-phone" style={{ aspectRatio: `${format.width}/${format.height}` }}>
      <div ref={rail} className="carousel-preview-rail" onScroll={e => setCurrent(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {Array.from({ length: doc.slides }, (_, i) => <div className="carousel-preview-slide" key={i}><Slide doc={doc} images={images} index={i} /></div>)}
      </div>
    </div>
    <div className="carousel-preview-controls"><button className="carousel-icon" disabled={current === 0} onClick={() => go(current - 1)} aria-label="Previous slide"><ChevronLeft size={20} /></button><span>{current + 1} / {doc.slides}</span><button className="carousel-icon" disabled={current === doc.slides - 1} onClick={() => go(current + 1)} aria-label="Next slide"><ChevronRight size={20} /></button></div>
    <p className="carousel-muted text-center text-xs">Swipe or use the arrow keys. Photos continue across the edges.</p>
  </dialog>;
}

export default function CarouselApp() {
  const { doc, setDoc, ready, saving, error: saveError, blocked, save } = useCarouselDraft();
  const [images, setImages] = useState<Map<string, HTMLImageElement>>(new Map());
  const [selected, setSelected] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [preview, setPreview] = useState(false);
  const [past, setPast] = useState<CarouselDocument[]>([]);
  const [future, setFuture] = useState<CarouselDocument[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<'jpeg' | 'png'>('jpeg');
  const [exported, setExported] = useState(false);
  const [slideWidth, setSlideWidth] = useState(280);
  const fileInput = useRef<HTMLInputElement>(null);
  const stageViewport = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const importLock = useRef(false);
  const drag = useRef<{ pointer: number; x: number; y: number; frame: CarouselFrame; width: number; height: number } | null>(null);
  const format = carouselFormat(doc.format);
  const active = doc.frames.find(f => f.id === selected);
  const activeIndex = doc.photos.findIndex(p => p.id === active?.photoId);
  const imagesReady = images.size === doc.photos.length && !imageError;

  const change = useCallback((next: CarouselDocument, history = true) => {
    if (history) { setPast(prev => [...prev.slice(-29), doc]); setFuture([]); }
    setDoc(next); setExported(false);
  }, [doc, setDoc]);
  const edit = (updates: Partial<PhotoEdits>) => {
    if (!active) return;
    change({ ...doc, frames: doc.frames.map(f => f.id === active.id ? { ...f, edits: { ...f.edits, ...updates } } : f) });
  };
  const reflow = (layout: CarouselLayout, photos = doc.photos) => {
    change({ ...doc, layout, photos, frames: layoutCarousel(photos, layout) }); setSelected(null);
  };
  const undo = () => {
    const previous = past.at(-1); if (!previous) return;
    setPast(past.slice(0, -1)); setFuture(prev => [...prev, doc]); setDoc({ ...previous, name: doc.name }); setSelected(null); setExported(false);
  };
  const redo = () => {
    const next = future.at(-1); if (!next) return;
    setFuture(future.slice(0, -1)); setPast(prev => [...prev, doc]); setDoc({ ...next, name: doc.name }); setSelected(null); setExported(false);
  };
  useEffect(() => {
    let cancelled = false;
    loadCarouselImages(doc.photos).then(result => { if (!cancelled) { setImages(result); setImageError(null); } })
      .catch((e: Error) => { if (!cancelled) setImageError(e.message); });
    return () => { cancelled = true; };
  }, [doc.photos]);
  useEffect(() => {
    const viewport = stageViewport.current; if (!viewport) return;
    const resize = () => setSlideWidth(clamp((viewport.clientWidth - 64) / Math.min(3, doc.slides), 180, 360));
    const observer = new ResizeObserver(resize); observer.observe(viewport); resize();
    return () => observer.disconnect();
  }, [doc.slides, doc.photos.length, ready]);

  const importPhotos = async (files: File[]) => {
    if (!ready || importLock.current) return;
    importLock.current = true; setBusy(true); setNotice(null);
    const valid = files.filter(f => f.type.startsWith('image/') && f.size <= 25 * 1024 * 1024).slice(0, 20 - doc.photos.length);
    let skipped = files.length - valid.length;
    const added: CarouselPhoto[] = [];
    try {
      for (const [i, file] of valid.entries()) {
        setProgress(`Opening photo ${i + 1} of ${valid.length}…`);
        try {
          const prepared = await imageCompression(file, { maxSizeMB: 2, maxWidthOrHeight: 2400, useWebWorker: true, libURL: '/browser-image-compression.js' });
          const previewUrl = URL.createObjectURL(prepared);
          try {
            const image = new window.Image(); image.src = previewUrl; await image.decode();
            added.push({ id: crypto.randomUUID(), file: prepared, previewUrl, width: image.naturalWidth, height: image.naturalHeight });
          } catch (e) { URL.revokeObjectURL(previewUrl); throw e; }
        } catch { skipped++; }
      }
      if (added.length) {
        const photos = [...doc.photos, ...added];
        setPast([]); setFuture([]); setSelected(null);
        change({ ...doc, photos, slides: doc.photos.length ? doc.slides : clamp(Math.ceil(photos.length / 2), 2, 20), frames: layoutCarousel(photos, doc.layout) }, false);
      }
      if (skipped) setNotice(`${skipped} file${skipped === 1 ? '' : 's'} skipped. Choose up to 20 supported images, each under 25 MB. Convert HEIC to JPEG if your browser cannot open it.`);
    } finally { importLock.current = false; setBusy(false); setProgress(''); }
  };
  const remove = (photo: CarouselPhoto) => {
    const photos = doc.photos.filter(p => p.id !== photo.id);
    setPast([]); setFuture([]); setSelected(null);
    change({ ...doc, photos, frames: layoutCarousel(photos, doc.layout) }, false);
    URL.revokeObjectURL(photo.previewUrl);
  };
  const download = async () => {
    setBusy(true); setNotice(null); setExported(false);
    try {
      await save();
      const zip = await exportCarousel(doc, exportFormat, n => setProgress(`Exporting slide ${n} of ${doc.slides}…`));
      const url = URL.createObjectURL(zip);
      const a = document.createElement('a'); a.href = url; a.download = `${doc.name.trim().replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 60) || 'photo-carousel'}.zip`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000); setExported(true);
    } catch (e) { setNotice(e instanceof Error ? e.message : 'Export failed. Please try again.'); }
    finally { setBusy(false); setProgress(''); }
  };

  if (!ready) return <main className="carousel-app grid min-h-dvh place-items-center"><p role="status">Opening your local carousel…</p></main>;

  return <main className="carousel-app" data-testid="carousel-app">
    <input ref={fileInput} type="file" multiple accept="image/*" hidden aria-label="Carousel photos" onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ''; void importPhotos(files); }} />
    <header className="carousel-header">
      <Link href="/" className="carousel-back" aria-label="Back to Photo Collage" aria-disabled={busy} onClick={event => { if (busy) event.preventDefault(); else void save(); }}><ArrowLeft size={18} /><span>Photo Collage</span></Link>
      <div className="carousel-title"><span className="carousel-eyebrow">Seamless carousel</span><input aria-label="Carousel name" maxLength={80} value={doc.name} disabled={busy} onChange={e => change({ ...doc, name: e.target.value }, false)} /></div>
      <div className="carousel-header-actions"><span className="carousel-save" role="status">{saveError ? 'Autosave unavailable' : saving ? 'Saving…' : <><Check size={13} /> Saved on this device</>}</span><ThemeToggle /><button className="carousel-button carousel-primary" disabled={busy || !doc.photos.length || !imagesReady} onClick={() => void download()}><Download size={16} /><span>Export ZIP</span></button></div>
    </header>
    <div className="carousel-workspace" aria-busy={busy}>
      <section className="carousel-workbench" aria-label="Panorama editor">
        <div className="carousel-toolbar"><div className="flex items-center gap-1"><button className="carousel-icon" aria-label="Undo" disabled={!past.length || busy} onClick={undo}><Undo2 size={17} /></button><button className="carousel-icon" aria-label="Redo" disabled={!future.length || busy} onClick={redo}><Redo2 size={17} /></button><span className="carousel-toolbar-divider" /><button className="carousel-button" disabled={busy || !doc.photos.length || !imagesReady} onClick={() => setPreview(true)}><Smartphone size={15} /> Swipe preview</button></div><span className="carousel-dimensions">{doc.slides} slides · {format.width} × {format.height}</span></div>
        {notice && <div role="alert" className="carousel-notice">{notice}<button onClick={() => setNotice(null)} aria-label="Dismiss notice"><X size={16} /></button></div>}
        {saveError && <div role="alert" className="carousel-notice">{saveError}{!blocked && <button onClick={() => void save()}>Retry save</button>}</div>}
        {imageError && <p role="alert" className="carousel-notice">{imageError}</p>}
        {busy && <p role="status" className="carousel-progress"><Loader2 size={16} className="animate-spin" /> {progress || 'Preparing export…'}</p>}
        {!doc.photos.length ? <div className="carousel-empty" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void importPhotos(Array.from(e.dataTransfer.files)); }}>
          <div className="carousel-demo" aria-hidden="true"><div /><div /><div /><span>01</span><span>02</span><span>03</span></div>
          <span className="carousel-eyebrow">A photo dump, with a flow</span><h1>One story.<br />Every swipe.</h1><p>Drop your photos into one continuous panorama.<br className="hidden sm:block" /> We’ll cut it into slides when you’re ready.</p>
          <button className="carousel-button carousel-primary" disabled={busy} onClick={() => fileInput.current?.click()}><ImagePlus size={18} /> Choose photos <ArrowRight size={16} /></button>
          <p className="carousel-empty-note"><ShieldCheck size={14} /> No account. No photo uploads. Free.</p>
        </div> : <>
          <div ref={stageViewport} className="carousel-stage-viewport" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void importPhotos(Array.from(e.dataTransfer.files)); }}>
            <div className="carousel-stage-wrap" style={{ width: slideWidth * doc.slides }}>
              <div className="carousel-slide-labels">{Array.from({ length: doc.slides }, (_, i) => <span style={{ width: slideWidth }} key={i}>{String(i + 1).padStart(2, '0')}<small>{i === 0 ? 'The opening' : i === doc.slides - 1 ? 'The last word' : 'Keep swiping'}</small></span>)}</div>
              <div ref={stage} className="carousel-stage" data-testid="carousel-stage" style={{ width: slideWidth * doc.slides, height: slideWidth * format.height / format.width, background: doc.background }}>
                {Array.from({ length: doc.slides }, (_, i) => <div className="carousel-stage-slide" key={i} style={{ width: slideWidth }}><Slide doc={doc} images={images} index={i} width={540} /></div>)}
                {doc.frames.map((frame, i) => <button key={frame.id} aria-label={`Edit photo ${i + 1}`} aria-pressed={selected === frame.id} className="carousel-frame"
                  style={{ left: `${frame.x * 100}%`, top: `${frame.y * 100}%`, width: `${frame.width * 100}%`, height: `${frame.height * 100}%`, touchAction: moving ? 'none' : 'pan-x pan-y', cursor: moving ? 'move' : 'pointer' }}
                  onClick={() => setSelected(frame.id)} disabled={busy}
                  onPointerDown={e => {
                    setSelected(frame.id);
                    if (!moving || busy) return;
                    const bounds = stage.current!.getBoundingClientRect();
                    drag.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, frame, width: bounds.width, height: bounds.height };
                    setPast(prev => [...prev.slice(-29), doc]); setFuture([]); e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={e => {
                    const d = drag.current; if (!d || d.pointer !== e.pointerId) return;
                    const moved = moveCarouselFrame(d.frame, d.frame.x + (e.clientX - d.x) / d.width, d.frame.y + (e.clientY - d.y) / d.height);
                    change({ ...doc, frames: doc.frames.map(f => f.id === moved.id ? moved : f) }, false);
                  }} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />)}
                {Array.from({ length: doc.slides - 1 }, (_, i) => <div key={i} className="carousel-seam" style={{ left: (i + 1) * slideWidth }} aria-hidden="true"><span>cut {i + 1}</span></div>)}
              </div>
              <p className="carousel-stage-hint"><Grip size={14} /> {moving ? 'Drag a photo frame. It can span several slides.' : 'Scroll to explore. Select a photo to crop, filter or move it.'}</p>
            </div>
          </div>
          <div className="carousel-photo-tray"><div className="carousel-photo-tray-heading"><span>{doc.photos.length} photos <small>· in layout order</small></span><button className="carousel-button" disabled={busy || doc.photos.length >= 20} onClick={() => fileInput.current?.click()}><Plus size={14} /> Add photos</button></div><div className="carousel-photos">
            {doc.photos.map((photo, i) => <div className="carousel-photo" key={photo.id}>
              <button className="carousel-photo-select" aria-label={`Select photo ${i + 1}`} aria-pressed={selected === photo.id} onClick={() => setSelected(photo.id)}><Image src={photo.previewUrl} alt={`Photo ${i + 1}`} fill sizes="84px" unoptimized /></button><span>{String(i + 1).padStart(2, '0')}</span>
              <button className="carousel-photo-remove" disabled={busy} aria-label={`Remove photo ${i + 1}`} onClick={() => remove(photo)}><X size={12} /></button>
              <div className="carousel-photo-order"><button disabled={busy || i === 0} aria-label={`Move photo ${i + 1} earlier`} onClick={() => { const photos = [...doc.photos]; [photos[i - 1], photos[i]] = [photos[i], photos[i - 1]]; reflow(doc.layout, photos); }}><ChevronLeft size={13} /></button><button disabled={busy || i === doc.photos.length - 1} aria-label={`Move photo ${i + 1} later`} onClick={() => { const photos = [...doc.photos]; [photos[i], photos[i + 1]] = [photos[i + 1], photos[i]]; reflow(doc.layout, photos); }}><ChevronRight size={13} /></button></div>
            </div>)}
          </div></div>
        </>}
        {exported && <p className="carousel-export-success" role="status"><Check size={16} /> ZIP downloaded. Post slides 01–{String(doc.slides).padStart(2, '0')} in order.</p>}
      </section>
      <aside className="carousel-inspector editor-inspector" aria-label="Carousel controls" inert={busy ? true : undefined}>
        <InspectorSection title="The canvas" description="One panorama. Numbered slides.">
          <div className="carousel-formats" role="group" aria-label="Slide format">{CAROUSEL_FORMATS.map(f => <button key={f.id} disabled={busy} aria-pressed={doc.format === f.id} onClick={() => change({ ...doc, format: f.id })}><span className="carousel-format-icon" style={{ aspectRatio: `${f.width}/${f.height}` }} /><strong>{f.name}</strong><small>{f.label}</small></button>)}</div>
          <div className="carousel-slide-count"><span>Slides</span><div><button className="carousel-icon" disabled={busy || doc.slides === 1} onClick={() => change({ ...doc, slides: doc.slides - 1 })} aria-label="Remove slide"><Minus size={15} /></button><input aria-label="Slide count" type="number" min={1} max={20} value={doc.slides} disabled={busy} onChange={e => { const n = e.target.valueAsNumber; if (Number.isInteger(n)) change({ ...doc, slides: clamp(n, 1, 20) }); }} /><button className="carousel-icon" disabled={busy || doc.slides === 20} onClick={() => change({ ...doc, slides: doc.slides + 1 })} aria-label="Add slide"><Plus size={15} /></button></div></div>
          <p className="carousel-muted text-xs">1–20 slides. Cut lines are guides; they won’t appear in your export.</p>
        </InspectorSection>
        <InspectorSection title="Find your flow" description="Rearranging a layout resets photo crops." action={<button className="carousel-icon" aria-label="Shuffle photos" disabled={busy || doc.photos.length < 2} onClick={() => { const photos = [...doc.photos]; for (let i = photos.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [photos[i], photos[j]] = [photos[j], photos[i]]; } reflow(doc.layout, photos); }}><Shuffle size={15} /></button>}>
          <div className="carousel-layouts">{LAYOUTS.map(layout => <button key={layout.id} disabled={busy} aria-pressed={doc.layout === layout.id} onClick={() => reflow(layout.id)}><span className={`carousel-layout-mini carousel-layout-${layout.id}`} aria-hidden="true"><i /><i /><i /><i /></span><span><strong>{layout.name}</strong><small>{layout.description}</small></span>{doc.layout === layout.id && <Check size={14} />}</button>)}</div>
        </InspectorSection>
        {active && <InspectorSection title={`Photo ${activeIndex + 1}`} description="Edits continue smoothly across slide edges." action={<button className="carousel-icon" onClick={() => setSelected(null)} aria-label="Deselect photo"><X size={15} /></button>}>
          <div className="carousel-edit-actions"><button className="carousel-button" aria-pressed={moving} disabled={busy} onClick={() => setMoving(!moving)}><Move size={14} /> Move frame</button><button className="carousel-button" disabled={busy} onClick={() => edit({ ...DEFAULT_EDITS })}><RotateCcw size={14} /> Reset crop</button></div>
          <SliderRow label="Zoom" value={active.edits.scale} min={1} max={3} step={.05} format={v => `${v.toFixed(2)}×`} onChange={scale => edit({ scale })} />
          <SliderRow label="Crop horizontally" value={active.edits.offsetX} min={-100} max={100} step={1} unit="%" onChange={offsetX => edit({ offsetX })} />
          <SliderRow label="Crop vertically" value={active.edits.offsetY} min={-100} max={100} step={1} unit="%" onChange={offsetY => edit({ offsetY })} />
          <SliderRow label="Rotate" value={active.edits.rotation} min={-180} max={180} step={1} unit="°" onChange={rotation => edit({ rotation })} />
          <label className="carousel-select-label">Filter<select aria-label="Photo filter" disabled={busy} value={active.edits.filter} onChange={e => edit({ filter: e.target.value as PhotoEdits['filter'] })}>{FILTER_OPTIONS.map(f => <option value={f.id} key={f.id}>{f.label}</option>)}</select></label>
          <SliderRow label="Brightness" value={active.edits.brightness} min={.5} max={1.5} step={.05} onChange={brightness => edit({ brightness })} />
          <SliderRow label="Position across panorama" value={active.x * 100} min={0} max={Math.max(.01, (1 - active.width) * 100)} step={.1} unit="%" onChange={x => change({ ...doc, frames: doc.frames.map(f => f.id === active.id ? moveCarouselFrame(f, x / 100, f.y) : f) })} />
        </InspectorSection>}
        <InspectorSection title="The finishing touches">
          <label className="carousel-color-label">Canvas color<input type="color" aria-label="Carousel background color" disabled={busy} value={doc.background} onChange={e => change({ ...doc, background: e.target.value })} /></label>
          <SliderRow label="Photo gap" value={doc.gap} min={0} max={40} step={1} unit="px" onChange={gap => change({ ...doc, gap })} />
          <label className="carousel-select-label">Export format<select aria-label="Export format" value={exportFormat} disabled={busy} onChange={e => setExportFormat(e.target.value as 'jpeg' | 'png')}><option value="jpeg">JPEG · smaller files</option><option value="png">PNG · lossless</option></select></label>
          <p className="carousel-muted text-xs">1080 px wide per slide. A ZIP of numbered images, each under 8 MB.</p>
        </InspectorSection>
        <div className="carousel-inspector-footer"><ShieldCheck size={15} /><p>Photos & edits stay on this device.<br />Your carousel autosaves separately from your collage.</p></div>
        {!!doc.photos.length && <div className="px-5 pb-5"><button className="carousel-button" disabled={busy} onClick={() => { if (window.confirm('Delete this saved carousel and its photos from this browser? Your regular collage is kept.')) { doc.photos.forEach(p => URL.revokeObjectURL(p.previewUrl)); setPast([]); setFuture([]); setSelected(null); change({ ...EMPTY_CAROUSEL }, false); } }}><Trash2 size={14} /> Delete saved carousel</button></div>}
      </aside>
    </div>
    {preview && <Preview doc={doc} images={images} onClose={() => setPreview(false)} />}
  </main>;
}
