'use client';

import { EditorStage } from './editor/EditorStage';
import type { EditorTab } from './editor/InspectorTabs';
import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Grip, Maximize2, Minus, Move, Plus, Redo2, RotateCcw, Shuffle, Smartphone, Undo2, X } from 'lucide-react';
import type { useCarouselHistory } from '@/hooks/useCarouselHistory';
import { CanvasColor, ExportFormat, InspectorSection, LayerPicker, LayoutChoice, PhotoFit, PhotoFilters, RatioChoice, SliderRow } from './editor/InspectorControls';
import { CAROUSEL_FORMATS, carouselFormat, clamp, drawCarouselSlide, layoutCarousel, loadCarouselImages, moveCarouselFrame, type CarouselDocument, type CarouselFrame, type CarouselLayout } from '@/utils/carousel';
import { DEFAULT_EDITS, type PhotoEdits } from '@/utils/photoEdits';

const LAYOUTS: { id: CarouselLayout; name: string }[] = [
  { id: 'flow', name: 'Panorama' },
  { id: 'rows', name: 'Contact sheet' },
  { id: 'focus', name: 'Main moment' },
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
  return <dialog ref={dialog} onCancel={onClose} onClose={onClose} className="studio-dialog carousel-preview" aria-label="Swipe preview"
    onKeyDown={e => { if (e.key === 'ArrowRight') { e.preventDefault(); go(current + 1); } if (e.key === 'ArrowLeft') { e.preventDefault(); go(current - 1); } }}>
    <div className="carousel-preview-header"><div><span className="carousel-eyebrow">Swipe preview</span><h2>{doc.name || 'My carousel'}</h2></div><button autoFocus className="studio-icon" onClick={onClose} aria-label="Close preview"><X size={20} /></button></div>
    <div className="carousel-phone" style={{ aspectRatio: `${format.width}/${format.height}` }}>
      <div ref={rail} className="carousel-preview-rail" onScroll={e => setCurrent(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {Array.from({ length: doc.slides }, (_, i) => <div className="carousel-preview-slide" key={i}><Slide doc={doc} images={images} index={i} /></div>)}
      </div>
    </div>
    <div className="carousel-preview-controls"><button className="studio-icon" disabled={current === 0} onClick={() => go(current - 1)} aria-label="Previous slide"><ChevronLeft size={20} /></button><span>{current + 1} / {doc.slides}</span><button className="studio-icon" disabled={current === doc.slides - 1} onClick={() => go(current + 1)} aria-label="Next slide"><ChevronRight size={20} /></button></div>
    <p className="carousel-muted text-center text-xs">Swipe or use the arrow keys. Photos continue across the edges.</p>
  </dialog>;
}

interface CarouselEditorProps {
  tab: EditorTab;
  toolsHost: HTMLDivElement | null;
  doc: CarouselDocument;
  history: ReturnType<typeof useCarouselHistory>;
  selected: string | null;
  setSelected: (id: string | null) => void;
  exportFormat: 'jpeg' | 'png';
  setExportFormat: (format: 'jpeg' | 'png') => void;
}

export default function CarouselEditor({ tab, toolsHost, doc, history, selected, setSelected, exportFormat, setExportFormat }: CarouselEditorProps) {
  const [images, setImages] = useState<Map<string, HTMLImageElement>>(new Map());
  const [moving, setMoving] = useState(false);
  const [preview, setPreview] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [fitAll, setFitAll] = useState(false);
  const [slideWidth, setSlideWidth] = useState(280);
  const stageViewport = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; x: number; y: number; frame: CarouselFrame; width: number; height: number } | null>(null);
  const format = carouselFormat(doc.format);
  const active = doc.frames.find(f => f.id === selected);
  const activeIndex = doc.photos.findIndex(p => p.id === active?.photoId);
  const imagesReady = images.size === doc.photos.length && !imageError;

  const { settings, change, undo, redo, canUndo, canRedo } = history;
  const edit = (updates: Partial<PhotoEdits>) => {
    if (!active) return;
    change({ ...settings, frames: doc.frames.map(f => f.id === active.id ? { ...f, edits: { ...f.edits, ...updates } } : f) });
  };
  const orderedPhotos = doc.frames.map(frame => doc.photos.find(photo => photo.id === frame.photoId)!);
  const position = doc.frames.findIndex(frame => frame.id === selected);
  const movePhoto = (offset: number) => {
    const order = [...orderedPhotos];
    const target = position + offset;
    if (position < 0 || target < 0 || target >= order.length) return;
    [order[position], order[target]] = [order[target], order[position]];
    const frames = layoutCarousel(order, doc.layout).map(frame => ({
      ...frame, edits: doc.frames.find(previous => previous.photoId === frame.photoId)!.edits,
    }));
    change({ ...settings, frames });
  };
  const reflow = (layout: CarouselLayout, photos = orderedPhotos) => {
    change({ ...settings, layout, frames: layoutCarousel(photos, layout) }); setSelected(null);
  };
  useEffect(() => {
    let cancelled = false;
    loadCarouselImages(doc.photos).then(result => { if (!cancelled) { setImages(result); setImageError(null); } })
      .catch((e: Error) => { if (!cancelled) setImageError(e.message); });
    return () => { cancelled = true; };
  }, [doc.photos]);
  useEffect(() => {
    const viewport = stageViewport.current; if (!viewport) return;
    const resize = () => {
      const style = getComputedStyle(viewport);
      const width = viewport.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      setSlideWidth(fitAll ? Math.min(width / doc.slides, 480) : clamp(width / Math.min(3, doc.slides), 180, 360));
    };
    const observer = new ResizeObserver(resize); observer.observe(viewport); resize();
    return () => observer.disconnect();
  }, [doc.slides, doc.photos.length, fitAll]);

  return <>
      <EditorStage label="Panorama editor" testId="carousel-editor" scrollable viewportRef={stageViewport} toolbar={<>
        <div className="carousel-toolbar"><div className="flex items-center gap-1"><button className="studio-icon" aria-label="Undo" disabled={!canUndo} onClick={undo}><Undo2 size={17} /></button><button className="studio-icon" aria-label="Redo" disabled={!canRedo} onClick={redo}><Redo2 size={17} /></button><button className="studio-icon" title="Fit all slides" aria-label="Fit all slides" aria-pressed={fitAll} onClick={() => setFitAll(!fitAll)}><Maximize2 size={16} /></button><span className="carousel-toolbar-divider" /><button className="inspector-secondary-button" disabled={!doc.photos.length || !imagesReady} onClick={() => setPreview(true)}><Smartphone size={15} /> Swipe preview</button></div><span className="carousel-dimensions">{doc.slides} slides · {format.width} × {format.height}</span></div>
        {imageError && <p role="alert" className="studio-notice">{imageError}</p>}
      </>}>
            <div className="carousel-stage-wrap" style={{ width: slideWidth * doc.slides }}>
              <div className="carousel-slide-labels">{Array.from({ length: doc.slides }, (_, i) => <span style={{ width: slideWidth }} key={i}>{slideWidth >= 58 ? 'Slide ' : ''}{String(i + 1).padStart(2, '0')}</span>)}</div>
              <div ref={stage} className="carousel-stage" data-testid="carousel-stage" style={{ width: slideWidth * doc.slides, height: slideWidth * format.height / format.width, background: doc.background }}>
                {Array.from({ length: doc.slides }, (_, i) => <div className="carousel-stage-slide" key={i} style={{ width: slideWidth }}><Slide doc={doc} images={images} index={i} width={540} /></div>)}
                {doc.frames.map((frame) => <button key={frame.id} aria-label={`Edit photo ${doc.photos.findIndex(p => p.id === frame.photoId) + 1}`} aria-pressed={selected === frame.id} className="carousel-frame"
                  style={{ left: `${frame.x * 100}%`, top: `${frame.y * 100}%`, width: `${frame.width * 100}%`, height: `${frame.height * 100}%`, touchAction: moving ? 'none' : 'pan-x pan-y', cursor: moving ? 'move' : 'pointer' }}
                  onClick={() => setSelected(frame.id)}
                  onPointerDown={e => {
                    setSelected(frame.id);
                    if (!moving) return;
                    const bounds = stage.current!.getBoundingClientRect();
                    drag.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, frame, width: bounds.width, height: bounds.height };
                    change(settings); e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={e => {
                    const d = drag.current; if (!d || d.pointer !== e.pointerId) return;
                    const moved = moveCarouselFrame(d.frame, d.frame.x + (e.clientX - d.x) / d.width, d.frame.y + (e.clientY - d.y) / d.height);
                    change({ ...settings, frames: doc.frames.map(f => f.id === moved.id ? moved : f) }, false);
                  }} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />)}
                {Array.from({ length: doc.slides - 1 }, (_, i) => <div key={i} className="carousel-seam" style={{ left: (i + 1) * slideWidth }} aria-hidden="true">{slideWidth >= 65 && <span>cut {i + 1}</span>}</div>)}
              </div>
              <p className="studio-stage-hint"><Grip size={14} /> {moving ? 'Drag a photo frame. It can span several slides.' : 'Scroll to explore. Select a photo to crop, filter or move it.'}</p>
            </div>
      </EditorStage>
      {toolsHost && createPortal(<div className="inspector-stack" role="group" aria-label="Carousel controls">
        {tab === 'layouts' && <>
        {doc.photos.length > 1 && <InspectorSection title="Photo layout" description="Rearranging a layout resets photo crops." action={<button className="studio-icon" aria-label="Shuffle photos" disabled={doc.photos.length < 2} onClick={() => { const photos = [...orderedPhotos]; for (let i = photos.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [photos[i], photos[j]] = [photos[j], photos[i]]; } reflow(doc.layout, photos); }}><Shuffle size={15} /></button>}>
          <div className="inspector-layouts">{LAYOUTS.map(layout => <LayoutChoice key={layout.id} name={layout.name} selected={doc.layout === layout.id}
            onClick={() => reflow(layout.id)} frames={layoutCarousel(orderedPhotos, layout.id).map(frame => ({
              x: frame.x * 100, y: frame.y * 100, width: frame.width * 100, height: frame.height * 100,
            }))} />)}</div>
        </InspectorSection>}
        <InspectorSection title="Slides">
          <div className="carousel-slide-count"><span>Slide count</span><div><button className="studio-icon" disabled={doc.slides === 1} onClick={() => change({ ...settings, slides: doc.slides - 1 })} aria-label="Remove slide"><Minus size={15} /></button><input aria-label="Slide count" type="number" min={1} max={20} value={doc.slides} onChange={e => { const n = e.target.valueAsNumber; if (Number.isInteger(n)) change({ ...settings, slides: clamp(n, 1, 20) }); }} /><button className="studio-icon" disabled={doc.slides === 20} onClick={() => change({ ...settings, slides: doc.slides + 1 })} aria-label="Add slide"><Plus size={15} /></button></div></div>
          <p className="carousel-muted text-xs">1–20 slides. Cut lines are guides; they won’t appear in your export.</p>
        </InspectorSection>
        </>}
        {(tab === 'adjust' || tab === 'filters') && <LayerPicker active={selected} onSelect={setSelected}
          layers={doc.photos.map((photo, index) => ({ id: photo.id, label: `Photo ${index + 1}`, photo }))} />}
        {tab === 'adjust' && !active && <p className="inspector-empty">Select a photo to adjust it.</p>}
        {tab === 'adjust' && active && <>
        <InspectorSection title="Image fit">
          <PhotoFit value={active.edits.fitMode} onChange={fitMode => edit({ fitMode })} />
        </InspectorSection>
        <InspectorSection title="Transform" action={<button className="studio-icon" onClick={() => setSelected(null)} aria-label="Deselect photo"><X size={15} /></button>}>
          <div className="carousel-edit-actions">{doc.photos.length > 1 && <button className="inspector-secondary-button" aria-pressed={moving} onClick={() => setMoving(!moving)}><Move size={14} /> Move frame</button>}<button className="inspector-secondary-button" onClick={() => edit({ ...DEFAULT_EDITS })}><RotateCcw size={14} /> Reset crop</button></div>
          {doc.photos.length > 1 && <div className="carousel-edit-actions">
            <button className="inspector-secondary-button" disabled={position === 0} onClick={() => movePhoto(-1)}><ChevronLeft size={14} />Earlier</button>
            <button className="inspector-secondary-button" disabled={position === doc.photos.length - 1} onClick={() => movePhoto(1)}>Later<ChevronRight size={14} /></button>
          </div>}
          <SliderRow label="Zoom" value={active.edits.scale} min={1} max={3} step={.05} format={v => `${v.toFixed(2)}×`} onChange={scale => edit({ scale })} />
          <SliderRow label="Crop horizontally" value={active.edits.offsetX} min={-100} max={100} step={1} unit="%" onChange={offsetX => edit({ offsetX })} />
          <SliderRow label="Crop vertically" value={active.edits.offsetY} min={-100} max={100} step={1} unit="%" onChange={offsetY => edit({ offsetY })} />
          <SliderRow label="Rotate" value={active.edits.rotation} min={-180} max={180} step={1} unit="°" onChange={rotation => edit({ rotation })} />
          <SliderRow label="Brightness" value={active.edits.brightness} min={.5} max={1.5} step={.05} onChange={brightness => edit({ brightness })} />
          {active.width < 1 && <SliderRow label="Position across panorama" value={active.x * 100} min={0} max={Math.max(.01, (1 - active.width) * 100)} step={.1} unit="%" onChange={x => change({ ...settings, frames: doc.frames.map(f => f.id === active.id ? moveCarouselFrame(f, x / 100, f.y) : f) })} />}
        </InspectorSection></>}
        {tab === 'filters' && <PhotoFilters selectedPhoto={doc.photos[activeIndex] ?? null}
          currentFilter={active?.edits.filter ?? DEFAULT_EDITS.filter} onPick={filter => edit({ filter })} />}
        {tab === 'format' && <>
          <InspectorSection title="Aspect ratio">
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Slide format">
              {CAROUSEL_FORMATS.map(f => <RatioChoice key={f.id} label={f.name} detail={f.label}
                ratio={f.width / f.height} selected={doc.format === f.id} onClick={() => change({ ...settings, format: f.id })} />)}
            </div>
          </InspectorSection>
          <InspectorSection title="Export">
            <ExportFormat value={exportFormat} onChange={setExportFormat} />
            <label className="inspector-field">File name<input maxLength={80} value={doc.name} onChange={e => change({ ...settings, name: e.target.value }, false)} /></label>
            <p className="inspector-detail">Each slide is 1080 px wide. The ZIP contains numbered images.</p>
          </InspectorSection>
        </>}
        {tab === 'style' && <>
          <InspectorSection title="Background">
            <CanvasColor label="Canvas color" color={doc.background} onChange={background => change({ ...settings, background })} />
          </InspectorSection>
          <InspectorSection title="Spacing">
            <SliderRow label="Photo gap" value={doc.gap} min={0} max={40} step={1} unit="px" onChange={gap => change({ ...settings, gap })} />
          </InspectorSection>
        </>}
      </div>, toolsHost)}
    {preview && <Preview doc={doc} images={images} onClose={() => setPreview(false)} />}
  </>;
}
