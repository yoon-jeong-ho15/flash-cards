import { useMemo, useState } from 'react';
import { ArchiveRestore, Folder } from 'lucide-react';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { Button } from '../ui/button';

/** The account page's list of archived folders, each with a button that brings it back to the library. */
export function ArchivedFolders() {
  const folders = useFlashcardStore((state) => state.folders);
  const sets = useFlashcardStore((state) => state.sets);
  const setFolderArchived = useFlashcardStore((state) => state.setFolderArchived);
  const [restoring, setRestoring] = useState<string | null>(null);
  const archived = useMemo(
    () => folders.filter((folder) => folder.archivedAt).sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0)),
    [folders]
  );

  const restore = async (id: string) => {
    setRestoring(id);
    try {
      await setFolderArchived(id, false);
    } catch {
      // The global storage alert reports the failure.
    } finally {
      setRestoring(null);
    }
  };

  return (
    <section aria-labelledby="archived-folders" className="mt-2 flex flex-col gap-2.5">
      <h2 id="archived-folders" className="text-h2">아카이브된 폴더</h2>
      <div className="surface flex flex-col gap-3 p-4">
        {archived.length === 0 ? (
          <p className="text-[13px] leading-5 text-muted-foreground">
            아카이브한 폴더가 없어요. 폴더 메뉴에서 아카이브하면 라이브러리와 오늘의 학습에서 숨겨지고, 여기서 다시 되살릴 수 있어요.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {archived.map((folder) => (
              <li key={folder.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-muted text-muted-foreground">
                  <Folder aria-hidden="true" className="h-[18px] w-[18px]" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p className="truncate text-[15px] font-semibold">{folder.title}</p>
                  <p className="text-label">
                    학습 세트 {sets.filter((set) => set.folderId === folder.id).length}개 · {new Date(folder.archivedAt!).toLocaleDateString('ko-KR')} 아카이브
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  isLoading={restoring === folder.id}
                  onClick={() => void restore(folder.id)}
                  leftIcon={<ArchiveRestore aria-hidden="true" className="h-4 w-4" />}
                  aria-label={`${folder.title} 폴더 되살리기`}
                >
                  되살리기
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
