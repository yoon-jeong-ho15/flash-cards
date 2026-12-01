import type { CardSet, SetSortOption } from '../types';

const compareTitles = (a: string, b: string) => a.localeCompare(b, 'ko', { numeric: true });

type Sortable = Pick<CardSet, 'title'> & { createdAt?: number; updatedAt?: number };

/** Sorts sets (or folders, which share title and timestamps) by name or most recent change. */
export function sortSets<T extends Sortable>(sets: readonly T[], sortBy: SetSortOption): T[] {
  return [...sets].sort((a, b) => {
    const timeA = a.updatedAt || a.createdAt || 0;
    const timeB = b.updatedAt || b.createdAt || 0;

    switch (sortBy) {
      case 'name-asc':
        return compareTitles(a.title, b.title) || timeB - timeA;
      case 'name-desc':
        return compareTitles(b.title, a.title) || timeB - timeA;
      case 'date-asc':
        return timeA === timeB ? compareTitles(a.title, b.title) : timeA - timeB;
      case 'date-desc':
        return timeA === timeB ? compareTitles(a.title, b.title) : timeB - timeA;
      default:
        return 0;
    }
  });
}
