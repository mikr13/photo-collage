import Image from 'next/image';
import { Images, Plus, X } from 'lucide-react';
import type { CarouselPhoto } from '@/utils/carousel';

export default function ProjectPhotos({ photos, selectedId, busy, canAdd, onSelect, onRemove, onAdd }: {
  photos: CarouselPhoto[];
  selectedId?: string | null;
  busy: boolean;
  canAdd: boolean;
  onSelect: (photo: CarouselPhoto) => void;
  onRemove: (photo: CarouselPhoto) => void;
  onAdd: () => void;
}) {
  return (
    <section className="studio-library" aria-label="Project photos">
      <div className="studio-library-label"><Images size={16} /><span>{photos.length} {photos.length === 1 ? 'photo' : 'photos'}</span></div>
      <div className="studio-thumbnails">
        {photos.map((photo, index) => {
          const selected = selectedId === photo.id;
          return <div className="studio-tile" key={photo.id}>
            <button className="studio-thumb" aria-pressed={selected} aria-label={`Select photo ${index + 1}`} disabled={busy}
              onClick={() => onSelect(photo)}>
              <Image src={photo.previewUrl} width={60} height={48} unoptimized alt="" />
            </button>
            <button className="studio-remove" disabled={busy} aria-label={`Remove photo ${index + 1}`} onClick={() => onRemove(photo)}><X size={12} /></button>
          </div>;
        })}
      </div>
      {canAdd && <button className="studio-add" onClick={onAdd} disabled={busy}><Plus size={16} />Add photos</button>}
    </section>
  );
}
