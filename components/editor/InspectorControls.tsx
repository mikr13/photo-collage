'use client';

import Image from 'next/image';
import { ArrowUpRight, ImagePlus, Loader2, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { PhotoData } from '@/types/photo';
import { BACKGROUND_PRESETS, DEFAULT_EDITS, editsToCssFilter, FILTER_OPTIONS, type PhotoEdits, type FilterId, type CollageStyle } from '@/utils/photoEdits';

export function InspectorSection({ title, description, action, children }: {
    title: string; description?: string; action?: ReactNode; children: ReactNode;
}) {
    return <section className="inspector-section">
        <div className="inspector-section-heading">
            <div><h3>{title}</h3>{description && <p>{description}</p>}</div>
            {action}
        </div>
        {children}
    </section>;
}

export function SliderRow({ label, value, min, max, step, unit, format, onChange }: {
    label: string; value: number; min: number; max: number; step: number; unit?: string;
    format?: (value: number) => string; onChange: (value: number) => void;
}) {
    const precision = step < 1 ? (String(step).split('.')[1]?.length ?? 0) : 0;
    return <div className="inspector-slider">
        <div className="inspector-slider-heading">
            <span>{label}</span>
            <div className="inspector-number">
                <input key={value} type="number" aria-label={`${label} value`} min={min} max={max} step={step}
                    defaultValue={Number(value.toFixed(precision))}
                    onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }}
                    onBlur={(event) => {
                        const parsed = Number(event.target.value);
                        const next = event.target.value.trim() && Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : value;
                        event.target.value = String(next);
                        onChange(Number(next.toFixed(precision)));
                    }} />
                <span aria-hidden="true">{unit ?? (format ? '×' : '')}</span>
            </div>
        </div>
        <input type="range" aria-label={label} min={min} max={max} step={step} value={value}
            aria-valuetext={format ? format(value) : `${value}${unit ?? ''}`}
            style={{ '--range-progress': `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
            onChange={(event) => onChange(Number(event.target.value))} />
    </div>;
}

export function LayerPicker({ layers, active, onSelect }: {
    layers: { id: string; label: string; photo: PhotoData | null }[];
    active: string | null; onSelect: (id: string) => void;
}) {
    const listRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const list = listRef.current;
        const selected = list?.querySelector('[aria-pressed="true"]');
        if (!list || !selected) return;
        const bounds = list.getBoundingClientRect();
        const item = selected.getBoundingClientRect();
        if (item.left < bounds.left) list.scrollLeft -= bounds.left - item.left;
        else if (item.right > bounds.right) list.scrollLeft += item.right - bounds.right;
    }, [active]);
    return <div className="inspector-layers" role="group" aria-label="Edit layer">
        <div className="inspector-eyebrow">Selected layer</div>
        <div ref={listRef} className="inspector-layer-list">
            {layers.map((layer) => <button key={layer.id} type="button" aria-pressed={active === layer.id}
                aria-label={`Edit ${layer.label.toLowerCase()}`} onClick={() => onSelect(layer.id)} className="inspector-layer">
                <span className="inspector-layer-thumb">{layer.photo && <Image src={layer.photo.previewUrl} alt="" fill unoptimized sizes="28px" className="object-cover" />}</span>
                <span>{layer.label}</span>
            </button>)}
        </div>
    </div>;
}

export function StyleInspector({ style, onUpdate, busy, error, onUpload, onEditBackground, onRemoveBackground }: {
    style: CollageStyle; onUpdate: (updates: Partial<CollageStyle>) => void; busy: boolean;
    error: string | null; onUpload: () => void; onEditBackground: () => void; onRemoveBackground: () => void;
}) {
    const background = style.backgroundImage;
    return <div className="inspector-stack">
        <InspectorSection title="Background" description="The canvas behind your photos">
            {background ? <div className="inspector-image-card">
                <div className="inspector-image-summary">
                    <span className="inspector-background-thumb"><Image src={background.photo.previewUrl} alt="Background preview" fill unoptimized sizes="44px" className="object-cover" /></span>
                    <div className="min-w-0 flex-1"><p className="inspector-card-title">Image background</p><p className="inspector-card-detail">{background.edits.fitMode === 'contain' ? 'Fit to canvas' : 'Fill canvas'}</p></div>
                    <button className="inspector-icon-button" disabled={busy} onClick={onUpload} aria-label="Replace background image" title="Replace image">{busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}</button>
                    <button className="inspector-icon-button inspector-danger" disabled={busy} onClick={onRemoveBackground} aria-label="Remove background image" title="Remove image"><Trash2 /></button>
                </div>
                <button className="inspector-edit-background" onClick={onEditBackground}>Adjust background <ArrowUpRight size={14} /></button>
            </div> : <button className="inspector-upload" disabled={busy} onClick={onUpload} aria-label="Add background image">
                <span className="inspector-upload-icon">{busy ? <Loader2 size={18} className="animate-spin" /> : <ImagePlus size={18} />}</span>
                <span><strong>{busy ? 'Opening image…' : 'Add an image'}</strong><small>Choose a background from your device</small></span>
                <span className="inspector-upload-plus">+</span>
            </button>}
            {error && <p role="alert" className="mt-2 text-xs text-red-500">{error}</p>}
            <CanvasColor label={background ? 'Base color' : 'Canvas color'} color={style.background} onChange={color => onUpdate({ background: color })} />
        </InspectorSection>
        <InspectorSection title="Spacing & shape" description="Give your composition room to breathe">
            <SliderRow label="Photo gap" value={style.gap} min={0} max={24} step={1} unit="px" onChange={(gap) => onUpdate({ gap })} />
            <SliderRow label="Photo corners" value={style.cornerRadius} min={0} max={32} step={1} unit="px" onChange={(cornerRadius) => onUpdate({ cornerRadius })} />
            <SliderRow label="Collage corners" value={style.outerCornerRadius} min={0} max={64} step={1} unit="px" onChange={(outerCornerRadius) => onUpdate({ outerCornerRadius })} />
            <SliderRow label="Outer padding" value={style.padding} min={0} max={40} step={1} unit="px" onChange={(padding) => onUpdate({ padding })} />
        </InspectorSection>
        <div className="inspector-footer"><button className="inspector-text-button" onClick={() => onUpdate({ background: '#ffffff', gap: 6, cornerRadius: 4, outerCornerRadius: 4, padding: 0 })}><RotateCcw size={13} /> Reset style</button></div>
    </div>;
}

export function CanvasColor({ label, color, onChange }: { label: string; color: string; onChange: (color: string) => void }) {
    return <>
            <div className="inspector-color-heading"><span>{label}</span><label className="inspector-color-value"><input type="color" aria-label="Custom background color" value={color} onChange={(event) => onChange(event.target.value)} /><span>{color.toUpperCase()}</span></label></div>
            <div className="inspector-swatches" role="group" aria-label="Canvas colors">
                {BACKGROUND_PRESETS.map((preset) => <button key={preset.value} type="button" title={preset.name} aria-label={`${preset.name} background`}
                    aria-pressed={color.toLowerCase() === preset.value.toLowerCase()} onClick={() => onChange(preset.value)}>
                    <span style={{ background: preset.value }} />
                </button>)}
            </div>
    </>;
}

export function ExportFormat({ value, onChange }: { value: 'jpeg' | 'png'; onChange: (value: 'jpeg' | 'png') => void }) {
    return <div className="grid grid-cols-2 gap-2" role="group" aria-label="Export format">
        {(['jpeg', 'png'] as const).map(format => <button key={format} type="button" className="inspector-choice"
            aria-pressed={value === format} onClick={() => onChange(format)}>{format === 'jpeg' ? 'JPG' : 'PNG'}</button>)}
    </div>;
}

export function RatioChoice({ label, detail, ratio, selected, onClick }: {
    label: string; detail: string; ratio: number; selected: boolean; onClick: () => void;
}) {
    return <button className="inspector-choice inspector-ratio" type="button" aria-pressed={selected} onClick={onClick}>
        <span className="inspector-ratio-symbol" aria-hidden="true"><i style={{ width: 25 * Math.min(ratio, 1), height: 25 / Math.max(ratio, 1) }} /></span>
        <span><strong>{label}</strong><small>{detail}</small></span>
    </button>;
}

export function PhotoFilters({
    selectedPhoto, currentFilter, onPick, onApplyAll,
}: {
    selectedPhoto: PhotoData | null;
    currentFilter: FilterId;
    onPick: (filter: FilterId) => void;
    onApplyAll?: (filter: FilterId) => void;
}) {
    if (!selectedPhoto) {
        return (
            <div className="inspector-empty">
                Select a photo to apply a filter.
            </div>
        );
    }

    return (
        <InspectorSection title="Filters" action={onApplyAll && <button onClick={() => onApplyAll(currentFilter)} className="inspector-secondary-button">Apply to all</button>}>
            <div className="grid grid-cols-4 gap-3">
                {FILTER_OPTIONS.map((opt) => {
                    const isSelected = opt.id === currentFilter;
                    const previewEdits: PhotoEdits = { ...DEFAULT_EDITS, filter: opt.id };
                    return (
                        <button
                            key={opt.id}
                            onClick={() => onPick(opt.id)}
                            aria-pressed={isSelected}
                            className={`group flex flex-col items-center gap-1 transition-transform ${isSelected ? 'scale-[1.04]' : ''}`}
                        >
                            <div className={`relative aspect-square w-full overflow-hidden rounded-lg bg-slate-200 dark:bg-slate-700
                                ${isSelected ? 'ring-2 ring-blue-500' : 'ring-1 ring-slate-300 group-hover:ring-slate-500 dark:ring-slate-700'}`}>
                                <div className="absolute inset-0" style={{ filter: editsToCssFilter(previewEdits) }}>
                                    <Image src={selectedPhoto.previewUrl} alt="" fill unoptimized className="object-cover" sizes="80px" />
                                </div>
                            </div>
                            <span className={`text-[11px] ${isSelected ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'}`}>{opt.label}</span>
                        </button>
                    );
                })}
            </div>
        </InspectorSection>
    );
}


export function PhotoFit({ value, onChange }: { value: PhotoEdits['fitMode']; onChange: (fit: PhotoEdits['fitMode']) => void }) {
    return <div className="grid grid-cols-2 gap-2" role="group" aria-label="Photo fit">
        {([{ id: 'cover', label: 'Fill', detail: 'Fill the frame' }, { id: 'contain', label: 'Fit', detail: 'Show full photo' }] as const)
            .map(option => <button key={option.id} className="inspector-choice" type="button"
                aria-pressed={value === option.id} onClick={() => onChange(option.id)}>
                <strong>{option.label}</strong><small>{option.detail}</small>
            </button>)}
    </div>;
}

export function LayoutChoice({ name, selected, frames, onClick }: {
    name: string; selected: boolean; frames: { x: number; y: number; width: number; height: number }[]; onClick: () => void;
}) {
    return <button type="button" className="inspector-choice inspector-layout" aria-pressed={selected}
        aria-label={name} title={name} onClick={onClick}>
        <span className="inspector-layout-diagram" aria-hidden="true">
            {frames.map((frame, index) => <i key={index} style={{
                left: `${frame.x}%`, top: `${frame.y}%`, width: `${frame.width}%`, height: `${frame.height}%`,
            }} />)}
        </span>
        <span className="inspector-layout-name">{name}</span>
    </button>;
}
