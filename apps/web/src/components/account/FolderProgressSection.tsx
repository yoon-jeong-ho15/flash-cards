import { useMemo } from 'react';
import { folderProgress, todayGroups, type FolderProgress } from '@flashcards/types';
import { sortSets } from '@flashcards/shared';
import { ChevronRight } from 'lucide-react';
import { useActiveLibrary } from '../../hooks/useActiveLibrary';
import { useSetSortPreference } from '../../hooks/useSetSortPreference';
import { Progress } from '../ui/progress';

function Row({ row: { title, recall, seen, seenPercent } }: { row: FolderProgress }) {
  return (
    <span className="flex min-w-0 flex-1 flex-col gap-1.5">
      <span className="break-words text-[15px] font-semibold">{title}</span>
      <span className="text-label flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
        {recall && <span>{recall}</span>}
        <span>{seen}</span>
      </span>
      <Progress value={seenPercent} indicatorClassName="bg-primary" aria-label="본 카드 비율" />
    </span>
  );
}

/** The account page's folders in the order of the today tab, each with its recall and the share of cards seen. */
export function FolderProgressSection({ now, onNavigateFolder }: { now: number; onNavigateFolder: (folderId: string) => void }) {
  const { folders, sets, cards } = useActiveLibrary();
  const [folderSort] = useSetSortPreference('flashcard_folder_sort');
  const rows = useMemo(
    () => folderProgress(todayGroups(sortSets(folders, folderSort), sets, cards), now),
    [folders, folderSort, sets, cards, now]
  );
  if (rows.length === 0) return null;

  return (
    <section aria-labelledby="folder-progress" className="mt-2 flex flex-col gap-2.5">
      <h2 id="folder-progress" className="text-h2">폴더별 진도</h2>
      <ul className="surface flex flex-col divide-y divide-border px-4">
        {rows.map((row) => {
          const { folderId } = row;
          return (
            <li key={row.key}>
              {folderId ? (
                <button
                  type="button"
                  onClick={() => onNavigateFolder(folderId)}
                  className="flex w-full items-center gap-3 rounded-[10px] py-3 text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring/25"
                >
                  <Row row={row} />
                  <ChevronRight aria-hidden="true" className="h-5 w-5 shrink-0 text-muted-foreground" />
                </button>
              ) : (
                <div className="flex py-3 pr-8">
                  <Row row={row} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
