import * as Dialog from '@radix-ui/react-dialog';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { useLocale } from '@/lib/locale';

const buttonClass = 'absolute flex h-11 w-11 items-center justify-center rounded-full bg-[#f5ecde]/90 text-[#493224] shadow-sm transition-colors hover:bg-white';

export function ImageLightbox({
  images,
  title,
  index,
  onIndexChange,
}: {
  images: readonly string[];
  title: string;
  index: number | null;
  onIndexChange: (index: number | null) => void;
}) {
  const { t } = useLocale();
  if (index === null || !images.length) return null;
  const current = index % images.length;
  const step = (offset: number) => onIndexChange((current + offset + images.length) % images.length);

  return <Dialog.Root open onOpenChange={(open) => { if (!open) onIndexChange(null); }}>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[100] bg-black/90" />
      <Dialog.Content
        dir="ltr"
        aria-describedby={undefined}
        className="fixed inset-0 z-[101] flex items-center justify-center p-4 sm:p-16"
        onClick={(event) => { if (event.target === event.currentTarget) onIndexChange(null); }}
        onKeyDown={(event) => {
          if (images.length < 2) return;
          if (event.key === 'ArrowLeft') step(-1);
          if (event.key === 'ArrowRight') step(1);
        }}
      >
        <Dialog.Title className="sr-only">{title}</Dialog.Title>
        <img src={images[current]} alt={`${title} ${current + 1}`} className="max-h-full max-w-full object-contain" />
        <Dialog.Close className={`${buttonClass} right-4 top-4`} aria-label={t('Close image')}><X size={20} /></Dialog.Close>
        {images.length > 1 && <>
          <button type="button" onClick={() => step(-1)} className={`${buttonClass} left-3 top-1/2 -translate-y-1/2`} aria-label={t('Previous image')}><ArrowLeft size={20} /></button>
          <button type="button" onClick={() => step(1)} className={`${buttonClass} right-3 top-1/2 -translate-y-1/2`} aria-label={t('Next image')}><ArrowRight size={20} /></button>
          <span className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-[#f5ecde]/90 px-3 py-1 text-xs text-[#493224]" aria-live="polite">{current + 1} / {images.length}</span>
        </>}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
