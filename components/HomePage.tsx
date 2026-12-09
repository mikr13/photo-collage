import { useRef, type ReactNode } from 'react';
import { ArrowUpRight, ImagePlus, LockKeyhole, Plus } from 'lucide-react';
import type { OutputMode } from '@/utils/carousel';
import type { WorkflowConfig } from '@/utils/workflows';

export default function StudioStart({ mode, modeSwitch, workflow, onChoose, busy, photoCount, canAdd, onNewProject }: {
  mode: OutputMode;
  modeSwitch: ReactNode;
  workflow: WorkflowConfig;
  onChoose: () => void;
  busy: boolean;
  photoCount: number;
  canAdd: boolean;
  onNewProject: () => void;
}) {
  const panorama = mode === 'carousel';
  const confirmation = useRef<HTMLDialogElement>(null);
  const chooser = useRef<HTMLButtonElement>(null);
  return <section className="studio-intro">
    <div className="studio-intro-copy">
      {modeSwitch}
      <h1 className="studio-mode-copy">
        <span aria-hidden={panorama}>{workflow.slug ? workflow.title : <>Your photos,<br />in one frame.</>}</span>
        <span aria-hidden={!panorama}>One photo.<br />Every swipe.</span>
      </h1>
      <p className="studio-mode-copy">
        <span aria-hidden={panorama}>{workflow.slug ? workflow.description : 'Start with a set for a collage, or one photo for a swipeable panorama. Switch formats anytime with the same photos.'}</span>
        <span aria-hidden={!panorama}>Stretch a photo across slides, or arrange a whole set into a panorama. Preview the swipe and export each slice in order.</span>
      </p>
      <div className="studio-start-actions" data-has-draft={photoCount > 0}>
        {photoCount > 0 ? <>
          <a className="studio-primary" href="#editor">Resume project<ArrowUpRight size={17} /></a>
          <button className="studio-secondary" onClick={() => confirmation.current?.showModal()} disabled={busy}><Plus size={17} />New project</button>
        </> : <button ref={chooser} className="studio-primary" onClick={onChoose} disabled={busy}><ImagePlus size={19} />Choose photos</button>}
      </div>
      {photoCount > 0 ? <div className="studio-draft-summary">
        <small>{photoCount} {photoCount === 1 ? 'photo' : 'photos'} in your project</small>
        {canAdd && <button className="studio-add" onClick={onChoose} disabled={busy}>Add photos</button>}
      </div> : <small>or drop images anywhere on this page</small>}
      <dialog ref={confirmation} className="studio-dialog studio-confirm" aria-labelledby="new-project-title" aria-describedby="new-project-warning">
        <h2 id="new-project-title">Start a new project?</h2>
        <p id="new-project-warning">Starting fresh will permanently discard this local draft, including its collage and carousel edits. Your original photos stay on your device.</p>
        <div className="studio-confirm-actions">
          <button type="button" autoFocus className="studio-secondary" onClick={() => confirmation.current?.close()}>Cancel</button>
          <button type="button" className="studio-primary" onClick={() => {
            confirmation.current?.close();
            onNewProject();
            requestAnimationFrame(() => chooser.current?.focus());
          }}>Discard draft and start</button>
        </div>
      </dialog>
      <div className="studio-private"><LockKeyhole size={14} />Free · On-device · No account</div>
    </div>
    <figure className="studio-example">
      <div className={`studio-print ${panorama ? 'studio-triptych' : 'studio-mosaic'}`} role="img" aria-label={panorama
        ? 'One mountain-lake photograph continuing across three portrait slides'
        : 'Three evening photographs: a cabin by an alpine lake, sunlit mountain peaks, and a red canoe on the shore'}>
        <div /><div /><div />
      </div>
      <figcaption><span className="studio-example-title">{panorama ? 'Seamless carousel' : 'Photo collage'}</span><span>{panorama ? '3 slides · 4:5' : '3 frames · landscape'}</span></figcaption>
    </figure>
  </section>;
}
