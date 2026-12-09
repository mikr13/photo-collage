'use client';

import { useRef } from 'react';
import { AlertCircle, Check, Loader2, ShieldCheck, X } from 'lucide-react';

export default function DraftStatus({ saving, error, blocked, hasPhotos, onRetry, onDelete }: {
  saving: boolean; error: string | null; blocked: boolean; hasPhotos: boolean;
  onRetry: () => Promise<void>; onDelete: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const label = error ? 'Not saved' : saving ? 'Saving on this device…' : hasPhotos ? 'Saved on this device' : 'Local autosave';
  return <>
    <button ref={button} type="button" aria-label={label} title={label} onClick={() => dialog.current?.showModal()}
      className="studio-header-button" data-error={!!error}>
      {error ? <AlertCircle size={15} /> : saving ? <Loader2 size={15} className="animate-spin" /> : hasPhotos ? <Check size={15} /> : <ShieldCheck size={15} />}
      <span className="hidden lg:inline">{error ? 'Not saved' : saving ? 'Saving…' : hasPhotos ? 'Saved' : 'Autosave'}</span>
    </button>
    <span className="sr-only" role={error ? 'alert' : 'status'}>{label}{error ? `. ${error}` : ''}</span>
    <dialog ref={dialog} aria-labelledby="draft-title" aria-describedby="draft-description" onClose={() => button.current?.focus()}
      className="studio-dialog">
      <div className="flex items-center justify-between gap-4"><h2 id="draft-title" className="text-lg font-semibold">Local autosave</h2><button type="button" aria-label="Close autosave details" onClick={() => dialog.current?.close()} className="grid h-10 w-10 place-items-center rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"><X size={18} /></button></div>
      <p id="draft-description" className="mt-3 text-sm leading-6 text-slate-500 dark:text-slate-400">Your photos, collage and carousel settings are automatically saved in this browser. Reopen this app to continue. Nothing is uploaded.</p>
      <p className="mt-3 text-xs leading-5 text-slate-500 dark:text-slate-400">Wait for “Saved” before closing. Browser or device storage can be cleared or evicted; export important work as a backup. Other browsers and devices have separate drafts.</p>
      {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm leading-5 text-red-700 dark:bg-red-950/40 dark:text-red-300">{error}</p>}
      {error && !blocked && <button type="button" className="mt-4 min-h-11 w-full rounded-xl bg-blue-500 text-sm font-semibold text-white" onClick={() => void onRetry()}>Retry local save</button>}
      {hasPhotos && !blocked && <button type="button" className="mt-5 min-h-11 w-full rounded-xl border border-red-300 text-sm font-medium text-red-600 dark:border-red-800 dark:text-red-400" onClick={() => { dialog.current?.close(); onDelete(); }}>Delete saved project</button>}
      <button type="button" className="studio-primary mt-3 w-full" onClick={() => dialog.current?.close()}>Done</button>
    </dialog>
  </>;
}
