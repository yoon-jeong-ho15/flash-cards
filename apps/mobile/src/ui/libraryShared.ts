import { StyleSheet } from 'react-native';
import type { Folder, SetSortOption } from '../core/types';
import { store } from '../platform/runtime';
import { confirm } from './kit';

export const setSortOptions: Array<[SetSortOption, string]> = [
  ['date-desc', '최근 수정순'],
  ['date-asc', '오래된 순'],
  ['name-asc', '이름 오름차순'],
  ['name-desc', '이름 내림차순'],
];

export const libraryStyles = StyleSheet.create({
  textAction: {
    minHeight: 44,
    paddingHorizontal: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
});

/** Asks before archiving a folder; `onDone` runs once it is archived. */
export const confirmArchive = (folder: Pick<Folder, 'id' | 'title'>, onDone: () => void) =>
  confirm(
    `'${folder.title}' 폴더를 아카이브할까요?`,
    '폴더와 안의 세트가 라이브러리와 오늘의 학습에서 사라져요. 자료는 그대로 남고, 마이페이지에서 언제든 되살릴 수 있어요.',
    async () => {
      await store.setFolderArchived(folder.id, true);
      onDone();
    },
  );
