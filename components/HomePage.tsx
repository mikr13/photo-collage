import { ArrowUpRight, ImagePlus, LockKeyhole } from 'lucide-react';
import type { OutputMode } from '@/utils/carousel';
import type { WorkflowConfig } from '@/utils/workflows';

export default function StudioStart({ mode, workflow, onChoose, busy, photoCount, canAdd }: {
  mode: OutputMode;
  workflow: WorkflowConfig;
  onChoose: () => void;
  busy: boolean;
  photoCount: number;
  canAdd: boolean;
}) {
  const panorama = mode === 'carousel';
  return <section className="studio-intro">
    <div className="studio-intro-copy">
      <h1>{panorama ? <>One photo.<br />Every swipe.</> : workflow.slug ? workflow.title : <>Your photos,<br />in one frame.</>}</h1>
      <p>{panorama
        ? 'Stretch a photo across slides, or arrange a whole set into a panorama. Preview the swipe and export each slice in order.'
        : workflow.slug ? workflow.description : 'Start with a set for a collage, or one photo for a swipeable panorama. Switch formats anytime with the same photos.'}</p>
      <div className="studio-start-actions">
        {photoCount > 0 && <a className="studio-primary studio-import" href="#editor">Resume project<ArrowUpRight size={17} /></a>}
        {canAdd && <button className={photoCount ? 'studio-add' : 'studio-primary studio-import'} onClick={onChoose} disabled={busy}>
          <ImagePlus size={19} />{photoCount ? 'Add photos' : 'Choose photos'}
        </button>}
      </div>
      <small>{photoCount ? `${photoCount} ${photoCount === 1 ? 'photo' : 'photos'} in your project` : 'or drop images anywhere on this page'}</small>
      <div className="studio-private"><LockKeyhole size={14} />Free · On-device · No account</div>
    </div>
    <figure className="studio-example">
      <div className={`studio-print ${panorama ? 'studio-triptych' : 'studio-mosaic'}`} role="img" aria-label={panorama
        ? 'One mountain-lake photograph continuing across three portrait slides'
        : 'A collage of a lakeside cabin, alpine peaks and their reflection'}>
        <div /><div /><div />
      </div>
      <figcaption><span>{panorama ? 'Seamless carousel' : 'Photo collage'}</span><span>{panorama ? '3 slides · 4:5' : '3 frames · landscape'}</span></figcaption>
    </figure>
  </section>;
}
