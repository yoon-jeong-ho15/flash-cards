import { coverColor, coverGlyph } from '@/lib/learning';
import { cn } from '@/lib/utils';
import { Folder, Layers } from 'lucide-react';

/** A set's soft cover color with its glyph; the UI stays neutral while each set keeps an identity. */
export function SetCover({ id, title, className }: { id: string; title: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      style={{ backgroundColor: coverColor(id) }}
      className={cn('flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-[17px] font-bold text-foreground', className)}
    >
      {coverGlyph(title)}
    </span>
  );
}

/** The mobile CollectionIcon: folders on a neutral tile, sets on the pale accent. */
export function CollectionIcon({ kind, size = 36 }: { kind: 'folder' | 'set'; size?: number }) {
  const Icon = kind === 'folder' ? Folder : Layers;
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, borderRadius: size >= 56 ? 16 : 12 }}
      className={cn(
        'flex shrink-0 items-center justify-center',
        kind === 'folder' ? 'bg-muted text-foreground' : 'bg-accent text-primary'
      )}
    >
      <Icon style={{ width: Math.round(size * 0.55), height: Math.round(size * 0.55) }} />
    </span>
  );
}
