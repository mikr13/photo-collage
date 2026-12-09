import Image from 'next/image';
import { Plus, X } from 'lucide-react';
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
      <div className="studio-library-heading">
        <h2>Photos <span>{photos.length}</span></h2>
        {canAdd && <button className="studio-add" onClick={onAdd} disabled={busy} aria-label="Add photos"><Plus size={15} />Add</button>}
      </div>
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
    </section>
  );
}
