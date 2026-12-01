'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import imageCompression from 'browser-image-compression';
import HomePage from '@/components/HomePage';
import PhotoSelection from '@/components/PhotoSelection';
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

import { PhotoData } from '@/types/photo';

type AppPhase = 'home' | 'selection' | 'editor';

const MAX_PHOTOS = 9;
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
  const [phase, setPhase] = useState<AppPhase>('home');

  // Photo state
  const [photos, setPhotos] = useState<PhotoData[]>([]);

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
  const photosRef = useRef<PhotoData[]>([]);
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
    setPhase(draft.phase);
  }, []);
  const draftState = useMemo<DraftState>(() => ({
    phase, workflowSlug: workflow.slug, photos, templateId: selectedTemplate.id,
    assignments: photoAssignments, edits: slotEdits, selectedSlot, style: collageStyle,
    aspectRatio: outputAspectRatio, exportOptions, labels: comparisonLabels,
  }), [phase, workflow.slug, photos, selectedTemplate.id, photoAssignments, slotEdits, selectedSlot, collageStyle, outputAspectRatio, exportOptions, comparisonLabels]);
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

  const processFiles = useCallback(async (incomingFiles: File[]) => {
    const imageFiles = incomingFiles.filter((file) => file.type.startsWith('image/'));
    const oversizedCount = imageFiles.filter((file) => file.size > MAX_SOURCE_BYTES).length;
    const files = imageFiles
      .filter((file) => file.size <= MAX_SOURCE_BYTES)
      .slice(0, maxPhotos - photos.length);

    if (oversizedCount > 0) {
      setImportNotice(`${oversizedCount} photo${oversizedCount === 1 ? '' : 's'} skipped because the file exceeded 25 MB.`);
    } else {
      setImportNotice(null);
    }

    if (files.length === 0 || processingRef.current) return;

    // Lock synchronously so two file/drop events in the same render cannot race.
    processingRef.current = true;

    if (phase === 'home') setPhase('selection');

    setIsProcessing(true);
    setProcessingProgress({ current: 0, total: files.length });

    const compressionOptions = {
      maxSizeMB: 1.5,
      maxWidthOrHeight: 1920,
      useWebWorker: true,
      libURL: '/browser-image-compression.js',
    };

    try {
      const newPhotos: PhotoData[] = [];
      let failedCount = 0;

      // Decode/compress sequentially to cap peak memory on mobile devices.
      for (const [index, original] of files.entries()) {
        try {
          const output = await imageCompression(original, compressionOptions);
          newPhotos.push({
            file: output,
            previewUrl: URL.createObjectURL(output),
          });
        } catch (error) {
          failedCount += 1;
          console.error('Failed to prepare image:', error);
        }
        setProcessingProgress({ current: index + 1, total: files.length });
      }

      if (failedCount > 0) {
        setImportNotice(`${failedCount} photo${failedCount === 1 ? '' : 's'} could not be decoded and ${failedCount === 1 ? 'was' : 'were'} skipped.`);
      }
      setPhotos((prev) => {
        const capacity = Math.max(0, maxPhotos - prev.length);
        const accepted = newPhotos.slice(0, capacity);
        newPhotos.slice(capacity).forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
        return [...prev, ...accepted];
      });
      if (newPhotos.length) { setPhotoAssignments(new Map()); setSlotEdits(new Map()); setSelectedSlot(null); }
      trackProductEvent('photos_prepared', {
        count: Math.min(newPhotos.length, Math.max(0, maxPhotos - photos.length)),
        workflow: workflow.slug || 'home',
      });
    } finally {
      processingRef.current = false;
      setIsProcessing(false);
      setProcessingProgress({ current: 0, total: 0 });
    }
  }, [phase, photos.length, maxPhotos, workflow.slug]);

  const handleFileInput = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    await processFiles(files);
  }, [processFiles]);

  const handleRemovePhoto = useCallback((index: number) => {
    if (photos.length === 1) requestDraftClear();
    setPhotoAssignments(new Map());
    setSlotEdits(new Map());
    setSelectedSlot(null);
    setPhotos((prev) => {
      const photo = prev[index];
      if (photo) {
        URL.revokeObjectURL(photo.previewUrl);
      }
      return prev.filter((_, i) => i !== index);
    });
  }, [photos.length, requestDraftClear]);

  // ===== COLLAGE PHASE HANDLERS =====

  const handleGroupIt = useCallback(() => {
    if (photos.length < 2) return;

    if (selectedTemplate.slots.length === photos.length && photoAssignments.size === photos.length) {
      setPhase('editor');
      return;
    }

    const configuredTemplate = workflow.templateId
      ? TEMPLATES.find((candidate) => candidate.id === workflow.templateId && candidate.slots.length === photos.length)
      : null;
    const template = configuredTemplate ?? getDefaultTemplate(photos.length);
    setSelectedTemplate(template);
    setPhotoAssignments(initAssignments(template, photos.length));
    setSlotEdits(initEdits(template, workflow.defaultFitMode));
    setSelectedSlot(null);
    setPhase('editor');
    trackProductEvent('editor_opened', {
      photo_count: photos.length,
      workflow: workflow.slug || 'home',
      fit: workflow.defaultFitMode,
    });
  }, [photos.length, workflow, selectedTemplate, photoAssignments]);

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
      const photosMap = new Map<string, PhotoData>();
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

  const handleCancelEditor = useCallback(() => {
    setSelectedSlot(null);
    setPhase('selection');
  }, []);

  const handleBackToHome = useCallback(() => {
    setPhase('home');
  }, []);

  const handleDeleteDraft = useCallback(() => {
    if (!window.confirm('Delete this saved collage and its photos from this device? This cannot be undone.')) return;
    requestDraftClear();
    photos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    photosRef.current = [];
    setPhotos([]);
    setPhotoAssignments(new Map());
    setSlotEdits(new Map());
    setCollageStyle(DEFAULT_STYLE);
    setSelectedTemplate(TEMPLATES[0]);
    setOutputAspectRatio(workflow.outputAspectRatio);
    setExportOptions(DEFAULT_EXPORT_OPTIONS);
    setComparisonLabels({ ...DEFAULT_COMPARISON_LABELS, enabled: workflow.comparisonLabels });
    setSelectedSlot(null);
    setShowExportFeedback(false);
    setPhase('home');
  }, [photos, workflow, requestDraftClear]);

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

  // ===== RENDER =====

  if (!autosave.ready) return <main className="grid min-h-dvh place-items-center bg-slate-50 text-sm text-slate-500 dark:bg-slate-950 dark:text-slate-400" role="status">Opening your local collage…</main>;

  const draftControls = <DraftStatus saving={autosave.saving} error={autosave.error} blocked={autosave.blocked}
    hasPhotos={photos.length > 0} onRetry={autosave.retry} onDelete={handleDeleteDraft} />;

  return (
    <>
      <div
        inert={showExportFeedback ? true : undefined}
        aria-hidden={showExportFeedback ? true : undefined}
      >
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileInput}
        className="hidden"
        multiple
        accept="image/*"
      />

      {phase === 'home' && (
        <HomePage onSelectPhotos={handleSelectPhotos} workflow={workflow} draftControls={draftControls}
          onResume={photos.length ? () => setPhase(photoAssignments.size === photos.length && photos.length >= 2 ? 'editor' : 'selection') : undefined} />
      )}

      {phase === 'selection' && (
        <PhotoSelection
          photos={photos}
          maxPhotos={maxPhotos}
          onAddPhotos={handleSelectPhotos}
          onDropPhotos={processFiles}
          onRemovePhoto={handleRemovePhoto}
          onGroupIt={handleGroupIt}
          onBack={handleBackToHome}
          isProcessing={isProcessing}
          processingProgress={processingProgress}
          importNotice={importNotice}
          draftControls={draftControls}
        />
      )}

      {phase === 'editor' && (
        <CollageEditor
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
          isSaving={isSaving}
          draftControls={draftControls}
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
          onSave={handleSave}
          onCancel={handleCancelEditor}
        />
      )}

      </div>

      {showExportFeedback && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-4 backdrop-blur-sm sm:items-center" role="presentation">
          <section
            ref={feedbackDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-feedback-title"
            onKeyDown={handleFeedbackKeyDown}
            className="w-full max-w-md rounded-[1.75rem] bg-white p-6 text-slate-950 shadow-2xl dark:bg-slate-900 dark:text-white"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-600">Export complete</p>
                <h2 id="export-feedback-title" className="mt-1 text-2xl font-semibold tracking-tight">What did you create?</h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">One tap helps improve {APP_NAME}. No image data is collected.</p>
              </div>
              <button
                onClick={handleCloseExportFeedback}
                aria-label="Close feedback"
                className="-mr-2 -mt-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:hover:bg-slate-800 dark:hover:text-white"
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
                  className="min-h-12 rounded-xl border border-slate-200 px-3 py-2 text-left text-sm font-medium transition hover:border-indigo-300 hover:bg-indigo-50 dark:border-slate-700 dark:hover:border-indigo-400 dark:hover:bg-indigo-400/10"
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
