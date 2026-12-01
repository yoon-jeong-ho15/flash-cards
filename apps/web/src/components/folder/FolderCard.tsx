import React, { memo } from 'react';
import { ChevronRight } from 'lucide-react';
import { Folder } from '../../types';
import { CollectionIcon } from '../common/Cover';

interface FolderCardProps {
  folder: Folder;
  setsCount: number;
  onClick: () => void;
}

/** Folders keep the mobile app's tabbed outline so they read differently from sets. */
export const FolderCard: React.FC<FolderCardProps> = memo(({ folder, setsCount, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={`${folder.title} 폴더 열기`}
    className="folder-surface w-full text-left focus-visible:outline-offset-2"
  >
    <span className="folder-body min-h-[136px]">
      <span className="flex items-center justify-between">
        <CollectionIcon kind="folder" />
        <ChevronRight className="h-[18px] w-[18px] text-icon" />
      </span>
      <span className="flex flex-1 flex-col gap-1">
        <span className="text-h2 line-clamp-2">{folder.title}</span>
        <span className="text-[13px] leading-5 text-muted-foreground">학습 세트 {setsCount}개</span>
      </span>
      {folder.description && (
        <span className="line-clamp-2 text-[13px] leading-5 text-muted-foreground">{folder.description}</span>
      )}
    </span>
  </button>
));

FolderCard.displayName = 'FolderCard';
