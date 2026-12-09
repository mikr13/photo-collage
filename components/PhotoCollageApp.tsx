'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo, useSyncExternalStore } from 'react';
import imageCompression from 'browser-image-compression';
import ProjectPhotos from './PhotoSelection';
import StudioStart from './HomePage';
import { useCarouselHistory } from '@/hooks/useCarouselHistory';
import { InspectorTabs, type EditorTab } from './editor/InspectorTabs';
import CarouselEditor from './CarouselEditor';
import ThemeToggle from './ThemeToggle';
import InstallPrompt from './InstallPrompt';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, Columns3, Download, Github, LayoutGrid, Loader2, PanelRightClose, PanelRightOpen, ChevronDown, ChevronUp, X } from 'lucide-react';
import { EMPTY_CAROUSEL_SETTINGS, clamp, exportCarousel, fitCarouselToPhotos, type CarouselPhoto, type OutputMode } from '@/utils/carousel';
import CollageEditor from '@/components/CollageEditor';
import { TEMPLATES, CollageTemplate, getDefaultTemplate, getTemplatesForPhotoCount } from '@/utils/templates';
import { saveCollage, DEFAULT_EXPORT_OPTIONS, DEFAULT_COMPARISON_LABELS, type ExportOptions, type ComparisonLabels } from '@/utils/collageGenerator';
import { PhotoEdits, DEFAULT_EDITS, CollageStyle, DEFAULT_STYLE } from '@/utils/photoEdits';
import { DEFAULT_WORKFLOW, getWorkflowConfig, type WorkflowConfig } from '@/utils/workflows';
import { useLocalDraft } from '@/hooks/useLocalDraft';
import type { DraftState } from '@/utils/localDraft';
import DraftStatus from '@/components/DraftStatus';
import { trackProductEvent } from '@/utils/analytics';
import { APP_NAME } from '@/utils/brand';


// Keep view navigation in browser history and the project in local autosave.
function subscribeToView(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}
const isEditorLocation = () => window.location.hash === '#editor';
const initialEditorLocation = () => false;

const MAX_PHOTOS = 20;
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;

const initAssignments = (template: CollageTemplate, photoCount: number) => {
  const assignments = new Map<string, number>();
  template.slots.forEach((slot, index) => {
    if (index < photoCount) {
      assignments.set(slot.id, index);
    }
  });
  return assignments;
};

const initEdits = (template: CollageTemplate, fitMode: PhotoEdits['fitMode']) => {
  if (fitMode === DEFAULT_EDITS.fitMode) return new Map<string, PhotoEdits>();
  return new Map(template.slots.map((slot) => [slot.id, { ...DEFAULT_EDITS, fitMode }]));
};

interface PhotoCollageAppProps {
  workflow?: WorkflowConfig;
}

export default function PhotoCollageApp({ workflow: initialWorkflow = DEFAULT_WORKFLOW }: PhotoCollageAppProps) {
  const [workflow, setWorkflow] = useState(initialWorkflow);
  const maxPhotos = workflow.photoCount ?? MAX_PHOTOS;
  const [tab, setTab] = useState<EditorTab>('layouts');
  const [mode, setMode] = useState<OutputMode>('collage');
  const modeChosen = useRef(false);
  const [toolsCollapsed, setToolsCollapsed] = useState(false);
  const [toolsHost, setToolsHost] = useState<HTMLDivElement | null>(null);
  const carouselHistory = useCarouselHistory();
  const { settings: carousel, reset: resetCarousel } = carouselHistory;
  const [selectedFrame, setSelectedFrame] = useState<string | null>(null);
  const [slideExportFormat, setSlideExportFormat] = useState<'jpeg' | 'png'>('jpeg');
  const [exportStatus, setExportStatus] = useState('');
  const [backgroundBusy, setBackgroundBusy] = useState(false);

  // Photo state
  const [photos, setPhotos] = useState<CarouselPhoto[]>([]);

  const editorRequested = useSyncExternalStore(subscribeToView, isEditorLocation, initialEditorLocation);
  const editing = editorRequested && photos.length > 0;

  // Collage state
  const [selectedTemplate, setSelectedTemplate] = useState<CollageTemplate>(TEMPLATES[0]);
  const [photoAssignments, setPhotoAssignments] = useState<Map<string, number>>(new Map());
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Edits keyed by slot id (only persisted as long as a template is in use)
  const [slotEdits, setSlotEdits] = useState<Map<string, PhotoEdits>>(new Map());
  // Collage-wide style
  const [collageStyle, setCollageStyle] = useState<CollageStyle>(DEFAULT_STYLE);
  const backgroundUrl = collageStyle.backgroundImage?.photo.previewUrl;
  useEffect(() => () => {
    if (backgroundUrl) URL.revokeObjectURL(backgroundUrl);
  }, [backgroundUrl]);
  // Output aspect ratio override (null = follow the layout's own ratio)
  const [outputAspectRatio, setOutputAspectRatio] = useState<number | null>(workflow.outputAspectRatio);
  const [exportOptions, setExportOptions] = useState<ExportOptions>(DEFAULT_EXPORT_OPTIONS);
  const [comparisonLabels, setComparisonLabels] = useState<ComparisonLabels>({
    ...DEFAULT_COMPARISON_LABELS,
    enabled: workflow.comparisonLabels,
  });
  const [showExportFeedback, setShowExportFeedback] = useState(false);

  // Processing state for image compression
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingProgress, setProcessingProgress] = useState({ current: 0, total: 0 });
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef<CarouselPhoto[]>([]);
  const processingRef = useRef(false);
  const feedbackShownRef = useRef(false);
  const feedbackDialogRef = useRef<HTMLElement>(null);
  const firstFeedbackButtonRef = useRef<HTMLButtonElement>(null);
  const feedbackReturnFocusRef = useRef<HTMLElement | null>(null);

  const restoreDraft = useCallback((draft: DraftState) => {
    setWorkflow(getWorkflowConfig(draft.workflowSlug));
    setPhotos(draft.photos);
    photosRef.current = draft.photos;
    setSelectedTemplate(TEMPLATES.find((template) => template.id === draft.templateId)!);
    setPhotoAssignments(draft.assignments);
    setSlotEdits(draft.edits);
    setSelectedSlot(draft.selectedSlot);
    setCollageStyle(draft.style);
    setOutputAspectRatio(draft.aspectRatio);
    setExportOptions(draft.exportOptions);
    setComparisonLabels(draft.labels);
    setMode(draft.mode);
    modeChosen.current = true;
    resetCarousel(draft.carousel);
    setSelectedFrame(draft.photos.length === 1 ? draft.photos[0].id : null);
    setSlideExportFormat(draft.slideExportFormat);
  }, [resetCarousel]);
  const draftState = useMemo<DraftState>(() => ({
    phase: photos.length ? 'editor' : 'home', mode, carousel, slideExportFormat, workflowSlug: workflow.slug, photos, templateId: selectedTemplate.id,
    assignments: photoAssignments, edits: slotEdits, selectedSlot, style: collageStyle,
    aspectRatio: outputAspectRatio, exportOptions, labels: comparisonLabels,
  }), [mode, carousel, slideExportFormat, workflow.slug, photos, selectedTemplate.id, photoAssignments, slotEdits, selectedSlot, collageStyle, outputAspectRatio, exportOptions, comparisonLabels]);
  const autosave = useLocalDraft(draftState, restoreDraft);
  const requestDraftClear = autosave.requestClear;

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  // Cleanup URLs on unmount
  useEffect(() => {
    return () => {
      photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
    };
  }, []);

  useEffect(() => {
    if (!showExportFeedback) return;

    feedbackReturnFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const frame = window.requestAnimationFrame(() => firstFeedbackButtonRef.current?.focus());

    return () => {
      window.cancelAnimationFrame(frame);
      feedbackReturnFocusRef.current?.focus();
      feedbackReturnFocusRef.current = null;
    };
  }, [showExportFeedback]);

  const editorTemplates = useMemo(
    () => getTemplatesForPhotoCount(photos.length),
    [photos.length]
  );

  // ===== PHOTO SELECTION HANDLERS =====

  const handleSelectPhotos = useCallback(() => {
    trackProductEvent('photo_picker_opened', { workflow: workflow.slug || 'home' });
    fileInputRef.current?.click();
  }, [workflow.slug]);

  // Both canvases use the same files. Carry slot edits with their photos when
  // a changed count requires a different collage template.
  const updatePhotos = (next: CarouselPhoto[]) => {
    const configured = TEMPLATES.find(t => t.id === workflow.templateId && t.slots.length === next.length);
    const template = configured ?? getDefaultTemplate(next.length);
    const edits = initEdits(template, workflow.defaultFitMode);
    const currentOrder = selectedTemplate.slots.map(slot => {
      const index = photoAssignments.get(slot.id);
      return index === undefined ? undefined : photos[index];
    });
    const ordered = [...currentOrder.filter((photo): photo is CarouselPhoto => !!photo && next.includes(photo)),
      ...next.filter(photo => !currentOrder.includes(photo))];
    const assignments = new Map<string, number>();
    template.slots.forEach((slot, i) => {
      const photo = ordered[i];
      if (!photo) return;
      assignments.set(slot.id, next.indexOf(photo));
      const oldSlot = selectedTemplate.slots[currentOrder.indexOf(photo)];
      const edit = oldSlot && slotEdits.get(oldSlot.id);
      if (edit) edits.set(slot.id, edit);
    });
    setPhotos(next);
    setSelectedTemplate(template);
    setPhotoAssignments(assignments);
    setSlotEdits(edits);
    setSelectedSlot(null);
    setSelectedFrame(next.length === 1 ? next[0].id : null);
    setExportStatus('');
    const updated = fitCarouselToPhotos(carousel, next);
    if (!photos.length && next.length) {
      updated.slides = next.length === 1
        ? clamp(Math.round(next[0].width / next[0].height / .8), 2, 20)
        : clamp(Math.ceil(next.length / 2), 2, 20);
    }
    resetCarousel(updated);
  };

  const processFiles = async (incomingFiles: File[]) => {
    const imageFiles = incomingFiles.filter((file) => file.type.startsWith('image/'));
    const files = imageFiles.filter(file => file.size <= MAX_SOURCE_BYTES).slice(0, maxPhotos - photos.length);
    const skipped = incomingFiles.length - files.length;
    if (processingRef.current || isSaving || backgroundBusy) return;
    setImportNotice(skipped ? `${skipped} file(s) skipped. Choose up to ${maxPhotos} images, each under 25 MB.` : null);
    if (!files.length) return;
    processingRef.current = true;
    setIsProcessing(true);
    setProcessingProgress({ current: 0, total: files.length });

    const compressionOptions = {
      maxSizeMB: 3,
      maxWidthOrHeight: 4320,
      useWebWorker: true,
      libURL: '/browser-image-compression.js',
    };

    try {
      const newPhotos: CarouselPhoto[] = [];
      let failedCount = 0;

      // Decode/compress sequentially to cap peak memory on mobile devices.
      for (const [index, original] of files.entries()) {
        try {
          const output = await imageCompression(original, compressionOptions);
          const previewUrl = URL.createObjectURL(output);
          try {
            const image = new window.Image();
            image.src = previewUrl;
            await image.decode();
            newPhotos.push({ file: output, previewUrl, id: crypto.randomUUID(), width: image.naturalWidth, height: image.naturalHeight });
          } catch (error) { URL.revokeObjectURL(previewUrl); throw error; }
        } catch (error) {
          failedCount += 1;
          console.error('Failed to prepare image:', error);
        }
        setProcessingProgress({ current: index + 1, total: files.length });
      }

      if (failedCount > 0) {
        setImportNotice(`${failedCount} photo${failedCount === 1 ? '' : 's'} could not be decoded and ${failedCount === 1 ? 'was' : 'were'} skipped.`);
      }
      if (newPhotos.length) {
        if (!photos.length && !modeChosen.current && !workflow.slug) {
          setMode(newPhotos.length === 1 ? 'carousel' : 'collage');
        }
        updatePhotos([...photos, ...newPhotos]);
        if (!isEditorLocation()) window.location.hash = 'editor';
      }
      trackProductEvent('photos_prepared', {
        count: Math.min(newPhotos.length, Math.max(0, maxPhotos - photos.length)),
        workflow: workflow.slug || 'home',
      });
    } finally {
      processingRef.current = false;
      setIsProcessing(false);
      setProcessingProgress({ current: 0, total: 0 });
    }
  };

  const handleFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    await processFiles(files);
  };

  const handleRemovePhoto = (photo: CarouselPhoto) => {
    if (photos.length === 1) {
      resetProject();
    } else {
      updatePhotos(photos.filter(item => item !== photo));
      URL.revokeObjectURL(photo.previewUrl);
    }
  };

  const handleTemplateSelect = useCallback((template: CollageTemplate) => {
    setSelectedTemplate(template);
    setPhotoAssignments(initAssignments(template, photos.length));
    setSelectedSlot(null);
    // Reset geometry when layout changes because slot IDs may not map cleanly.
    setSlotEdits(initEdits(template, workflow.defaultFitMode));
  }, [photos.length, workflow.defaultFitMode]);

  // Click-to-select. If the same slot is tapped again it toggles off.
  // Inline UI in the editor handles "swap" via an explicit action.
  const handleSlotClick = useCallback((slotId: string) => {
    setSelectedSlot((prev) => (prev === slotId ? null : slotId));
  }, []);

  const handleSwapSlots = useCallback((slotA: string, slotB: string) => {
    setPhotoAssignments((prev) => {
      const newMap = new Map(prev);
      const p1 = prev.get(slotA);
      const p2 = prev.get(slotB);
      if (p1 !== undefined) newMap.set(slotB, p1); else newMap.delete(slotB);
      if (p2 !== undefined) newMap.set(slotA, p2); else newMap.delete(slotA);
      return newMap;
    });
    // Also swap edits so the visual edit follows the photo.
    setSlotEdits((prev) => {
      const newMap = new Map(prev);
      const e1 = prev.get(slotA);
      const e2 = prev.get(slotB);
      if (e1) newMap.set(slotB, e1); else newMap.delete(slotB);
      if (e2) newMap.set(slotA, e2); else newMap.delete(slotA);
      return newMap;
    });
  }, []);

  const handleUpdateSlotEdits = useCallback((slotId: string, updates: Partial<PhotoEdits>) => {
    setSlotEdits((prev) => {
      const newMap = new Map(prev);
      const current = prev.get(slotId) ?? DEFAULT_EDITS;
      newMap.set(slotId, { ...current, ...updates });
      return newMap;
    });
  }, []);

  const handleResetSlotEdits = useCallback((slotId: string) => {
    setSlotEdits((prev) => {
      const newMap = new Map(prev);
      if (workflow.defaultFitMode === DEFAULT_EDITS.fitMode) {
        newMap.delete(slotId);
      } else {
        newMap.set(slotId, { ...DEFAULT_EDITS, fitMode: workflow.defaultFitMode });
      }
      return newMap;
    });
  }, [workflow.defaultFitMode]);

  // Apply the same edit (filter/preset) to every slot.
  const handleApplyEditToAll = useCallback((updates: Partial<PhotoEdits>) => {
    setSlotEdits((prev) => {
      const newMap = new Map(prev);
      selectedTemplate.slots.forEach((slot) => {
        const current = newMap.get(slot.id) ?? DEFAULT_EDITS;
        newMap.set(slot.id, { ...current, ...updates });
      });
      return newMap;
    });
  }, [selectedTemplate]);

  const handleUpdateStyle = useCallback((updates: Partial<CollageStyle>) => {
    setCollageStyle((prev) => ({ ...prev, ...updates }));
  }, []);

  const handleSetAspectRatio = useCallback((ratio: number | null) => {
    setOutputAspectRatio(ratio);
  }, []);

  const handleUpdateExportOptions = useCallback((updates: Partial<ExportOptions>) => {
    setExportOptions((previous) => ({ ...previous, ...updates }));
  }, []);

  const handleUpdateComparisonLabels = useCallback((updates: Partial<ComparisonLabels>) => {
    setComparisonLabels((previous) => ({ ...previous, ...updates }));
  }, []);

  const handleSave = useCallback(async () => {
    if (photos.length === 0) return;

    setIsSaving(true);
    try {
      const photosMap = new Map<string, CarouselPhoto>();
      photoAssignments.forEach((photoIndex, slotId) => {
        if (photos[photoIndex]) {
          photosMap.set(slotId, photos[photoIndex]);
        }
      });

      const result = await saveCollage(
        selectedTemplate,
        photosMap,
        slotEdits,
        collageStyle,
        outputAspectRatio,
        exportOptions,
        comparisonLabels,
      );
      if (result === 'canceled') return;
      trackProductEvent('export_completed', {
        format: exportOptions.format,
        width: exportOptions.width,
        method: result,
        photo_count: photos.length,
        workflow: workflow.slug || 'home',
      });
      if (!feedbackShownRef.current) {
        feedbackShownRef.current = true;
        setShowExportFeedback(true);
      }
    } catch (error) {
      console.error('Failed to save collage:', error);
      trackProductEvent('export_failed', {
        format: exportOptions.format,
        width: exportOptions.width,
        workflow: workflow.slug || 'home',
      });
      alert('Failed to save collage. Please try again.');
    } finally {
      setIsSaving(false);
    }
  }, [photos, photoAssignments, selectedTemplate, slotEdits, collageStyle, outputAspectRatio, exportOptions, comparisonLabels, workflow.slug]);

  const resetProject = (nextWorkflow = workflow) => {
    setWorkflow(nextWorkflow);
    requestDraftClear();
    if (isEditorLocation()) window.location.replace('#home');
    photos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    photosRef.current = [];
    setPhotos([]);
    setPhotoAssignments(new Map());
    setSlotEdits(new Map());
    setCollageStyle(DEFAULT_STYLE);
    setSelectedTemplate(TEMPLATES[0]);
    setOutputAspectRatio(nextWorkflow.outputAspectRatio);
    setExportOptions(DEFAULT_EXPORT_OPTIONS);
    setComparisonLabels({ ...DEFAULT_COMPARISON_LABELS, enabled: nextWorkflow.comparisonLabels });
    setSelectedSlot(null);
    setShowExportFeedback(false);
    feedbackShownRef.current = false;
    setToolsCollapsed(false);
    resetCarousel(EMPTY_CAROUSEL_SETTINGS);
    setMode('collage');
    setTab('layouts');
    setSelectedFrame(null);
    setSlideExportFormat('jpeg');
    modeChosen.current = false;
    setExportStatus('');
    setImportNotice(null);
  };
  const handleDeleteDraft = () => {
    if (window.confirm('Delete this project, including its photos and both layouts, from this device?')) resetProject();
  };

  const handleSlideExport = async () => {
    setIsSaving(true);
    setImportNotice(null);
    try {
      const zip = await exportCarousel({ ...carousel, photos }, slideExportFormat,
        slide => setExportStatus(`Exporting slide ${slide} of ${carousel.slides}…`));
      const url = URL.createObjectURL(zip);
      const link = document.createElement('a');
      link.href = url;
      link.download = (carousel.name.trim().replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 60) || 'carousel') + '.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setExportStatus(`Exported ${carousel.slides} numbered slides.`);
    } catch (error) {
      setImportNotice(error instanceof Error ? error.message : 'Slide export failed. Please try again.');
      setExportStatus('');
    } finally { setIsSaving(false); }
  };

  const handleCloseExportFeedback = useCallback(() => {
    setShowExportFeedback(false);
  }, []);

  const handleExportFeedback = useCallback((category: string) => {
    trackProductEvent('export_feedback', {
      category,
      workflow: workflow.slug || 'home',
    });
    handleCloseExportFeedback();
  }, [handleCloseExportFeedback, workflow.slug]);

  const handleFeedbackKeyDown = useCallback((event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      handleCloseExportFeedback();
      return;
    }
    if (event.key !== 'Tab') return;

    const focusable = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'),
    );
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }, [handleCloseExportFeedback]);

  const carouselDocument = useMemo(() => ({ ...carousel, photos }), [carousel, photos]);
  const busy = isProcessing || isSaving || backgroundBusy;
  const navigateHome: NonNullable<React.ComponentProps<typeof Link>['onNavigate']> = event => {
    setExportStatus('');
    if (window.location.pathname === '/') {
      event.preventDefault();
      window.location.hash = 'home';
    }
  };
  const chooseMode = (next: OutputMode) => {
    modeChosen.current = true;
    setMode(next);
    setExportStatus('');
  };

  if (!autosave.ready) return <main className="grid min-h-dvh place-items-center bg-slate-50 text-sm text-slate-500 dark:bg-slate-950 dark:text-slate-400" role="status">Opening your local collage…</main>;

  const draftControls = <DraftStatus saving={autosave.saving} error={autosave.error} blocked={autosave.blocked}
    hasPhotos={photos.length > 0} onRetry={autosave.retry} onDelete={handleDeleteDraft} />;

  const modeSwitch = (
    <div className="studio-formats" role="group" aria-label="Output format">
      <button disabled={busy} aria-pressed={mode === 'collage'} onClick={() => chooseMode('collage')}><LayoutGrid size={17} />Collage</button>
      <button aria-label="Seamless carousel" disabled={busy} aria-pressed={mode === 'carousel'} onClick={() => chooseMode('carousel')}><Columns3 size={17} aria-hidden="true" />{editing ? 'Carousel' : 'Seamless carousel'}</button>
    </div>
  );

  return (
    <>
      <div
        inert={showExportFeedback ? true : undefined}
        aria-hidden={showExportFeedback ? true : undefined}
      >
      <input
        aria-label="Project photos"
        type="file"
        ref={fileInputRef}
        onChange={handleFileInput}
        className="hidden"
        multiple
        accept="image/*"
      />

      <main className={`studio ${editing ? 'studio-editing' : 'studio-start'}`}
        onDragOver={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
        onDrop={event => { event.preventDefault(); if (!busy) void processFiles(Array.from(event.dataTransfer.files)); }}>
        <header id="home" className="studio-header">
          <div className="studio-header-leading">
            {editing && <Link href="/#home" onNavigate={navigateHome} aria-label="Back to home" title="Back to home" className="studio-home"><ArrowLeft size={19} aria-hidden="true" /></Link>}
            <Link href="/#home" onNavigate={navigateHome} aria-label="Photo Collage home" className="studio-brand"><Image src="/icon-rounded.svg" width={32} height={32} alt="" /><span>{APP_NAME}</span></Link>
          </div>
          <div className="studio-header-actions"><div inert={busy ? true : undefined}>{draftControls}</div><InstallPrompt /><ThemeToggle />
            {!editing && <Link href="/privacy" className="studio-link">Privacy</Link>}
            {editing && <button className="studio-primary" disabled={busy} onClick={mode === 'carousel' ? handleSlideExport : handleSave}>
              {isSaving ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
              {mode === 'carousel' ? 'Export slides' : 'Export image'}
            </button>}
          </div>
        </header>
        <div className="studio-body">
          {importNotice && <div role="alert" className="studio-notice">{importNotice}<button aria-label="Dismiss notice" onClick={() => setImportNotice(null)}><X size={16} /></button></div>}
          {(isProcessing || (editing && exportStatus)) && <p role="status" className="studio-progress">{isProcessing ? `Preparing photo ${Math.min(processingProgress.current + 1, processingProgress.total)} of ${processingProgress.total}…` : exportStatus}</p>}
          {!editing ? <StudioStart mode={mode} modeSwitch={modeSwitch} workflow={initialWorkflow} onChoose={handleSelectPhotos} onNewProject={() => resetProject(initialWorkflow)} busy={busy} photoCount={photos.length} canAdd={photos.length < maxPhotos} /> :
            <div className="studio-canvas" data-tools-collapsed={toolsCollapsed} inert={(isProcessing || isSaving) ? true : undefined}>
              {mode === 'carousel'
                ? <CarouselEditor tab={tab} toolsHost={toolsHost} key={photos.map(p => p.id).join(':')} doc={carouselDocument} history={carouselHistory}
                  selected={selectedFrame} setSelected={setSelectedFrame} exportFormat={slideExportFormat} setExportFormat={setSlideExportFormat} />
                : <CollageEditor tab={tab} setTab={setTab}
                  toolsHost={toolsHost}
                  onBackgroundBusy={setBackgroundBusy}
                  photos={photos}
                  templates={editorTemplates}
                  selectedTemplate={selectedTemplate}
                  photoAssignments={photoAssignments}
                  selectedSlot={selectedSlot}
                  slotEdits={slotEdits}
                  collageStyle={collageStyle}
                  outputAspectRatio={outputAspectRatio}
                  exportOptions={exportOptions}
                  comparisonLabels={comparisonLabels}
                  onTemplateSelect={handleTemplateSelect}
                  onSlotClick={handleSlotClick}
                  onSwapSlots={handleSwapSlots}
                  onUpdateSlotEdits={handleUpdateSlotEdits}
                  onResetSlotEdits={handleResetSlotEdits}
                  onApplyEditToAll={handleApplyEditToAll}
                  onUpdateStyle={handleUpdateStyle}
                  onSetAspectRatio={handleSetAspectRatio}
                  onUpdateExportOptions={handleUpdateExportOptions}
                  onUpdateComparisonLabels={handleUpdateComparisonLabels}
                />}
              <aside className="studio-inspector editor-inspector" aria-label="Project controls">
                <div className="studio-inspector-bar">
                  {modeSwitch}
                  <button type="button" className="studio-fold" onClick={() => setToolsCollapsed(value => !value)}
                    aria-expanded={!toolsCollapsed} aria-controls="studio-tools" aria-label={toolsCollapsed ? 'Show editor tools' : 'Hide editor tools'}
                    title={toolsCollapsed ? 'Show editor tools' : 'Hide editor tools'}>
                    {toolsCollapsed ? <PanelRightOpen className="fold-horizontal" size={17} /> : <PanelRightClose className="fold-horizontal" size={17} />}
                    {toolsCollapsed ? <ChevronUp className="fold-vertical" size={18} /> : <ChevronDown className="fold-vertical" size={18} />}
                  </button>
                </div>
                <div id="studio-tools" className="studio-tools-scroll" hidden={toolsCollapsed}>
                  <ProjectPhotos photos={photos} busy={busy} canAdd={photos.length < maxPhotos}
                    selectedId={mode === 'carousel' ? selectedFrame : photos[photoAssignments.get(selectedSlot ?? '') ?? -1]?.id}
                    onSelect={photo => {
                      if (mode === 'carousel') setSelectedFrame(photo.id);
                      else setSelectedSlot(selectedTemplate.slots.find(s => photos[photoAssignments.get(s.id) ?? -1]?.id === photo.id)?.id ?? null);
                    }}
                    onRemove={handleRemovePhoto} onAdd={handleSelectPhotos} />
                  <InspectorTabs active={tab} onChange={setTab}><div ref={setToolsHost} /></InspectorTabs>
                </div>
              </aside>
            </div>}
        </div>
        {!editing && (
          <footer className="studio-footer">
            <p>Created with <span role="img" aria-label="love">❤️</span> by <a href="https://mikr13.com/" rel="author">Mihir Pandey</a></p>
            <a className="inline-grid size-11 place-items-center rounded-lg hover:bg-[var(--panel)]" href="https://github.com/mikr13/photo-collage" aria-label="GitHub repository" title="GitHub repository">
              <Github size={22} aria-hidden="true" />
            </a>
          </footer>
        )}
      </main>
      </div>

      {showExportFeedback && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-4 backdrop-blur-sm sm:items-center" role="presentation">
          <section
            ref={feedbackDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-feedback-title"
            onKeyDown={handleFeedbackKeyDown}
            className="studio-dialog"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-600">Export complete</p>
                <h2 id="export-feedback-title" className="mt-1 text-2xl font-semibold tracking-tight">What did you create?</h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">One tap helps improve {APP_NAME}. No image data is collected.</p>
              </div>
              <button
                onClick={handleCloseExportFeedback}
                aria-label="Close feedback"
                className="-mr-2 -mt-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                ×
              </button>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-2">
              {[
                ['personal', 'Personal collage'],
                ['before_after', 'Before and after'],
                ['business', 'Business post'],
                ['product', 'Product listing'],
                ['school_work', 'School or work'],
                ['other', 'Something else'],
              ].map(([value, label], index) => (
                <button
                  ref={index === 0 ? firstFeedbackButtonRef : undefined}
                  key={value}
                  onClick={() => handleExportFeedback(value)}
                  className="min-h-12 rounded-xl border border-slate-200 px-3 py-2 text-left text-sm font-medium transition hover:border-blue-300 hover:bg-blue-50 dark:border-slate-700 dark:hover:border-blue-400 dark:hover:bg-blue-400/10"
                >
                  {label}
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
