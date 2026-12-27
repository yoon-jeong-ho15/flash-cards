import { recallTally } from './recall.ts';
import { NO_FOLDER, type TodayGroup } from './today.ts';

/** How far a folder has come, in the words both apps show. */
export interface FolderProgress {
  key: string;
  /** Left out for the cards outside every folder: there is no folder to open. */
  folderId?: string;
  title: string;
  /** Share of the cards answered at least once, 0-100, unrounded. */
  seenPercent: number;
  /** Average recall of the cards seen; left out before the first one. */
  recall?: string;
  seen: string;
}

const count = (n: number) => n.toLocaleString('ko-KR');

export function folderProgress(groups: TodayGroup[], now: number): FolderProgress[] {
  return groups.map(({ key, title, cards }) => {
    const { total, newCount, average } = recallTally(cards, now);
    const seen = total - newCount;
    return {
      key,
      ...(key !== NO_FOLDER && { folderId: key }),
      title,
      seenPercent: total > 0 ? (seen / total) * 100 : 0,
      ...(average !== undefined && { recall: `기억 확률 ${Math.round(average)}%` }),
      seen: seen > 0 ? `본 카드 ${count(seen)} / ${count(total)}` : `아직 시작하지 않았어요 · ${count(total)}장`,
    };
  });
}
