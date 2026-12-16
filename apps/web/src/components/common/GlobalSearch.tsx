import React, { useDeferredValue, useEffect, useId, useMemo, useState } from 'react';
import { Search, ArrowUpRight, X, FileText } from 'lucide-react';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { Modal } from './Modal';
import { Input } from '@/components/ui/input';
import { richTextToText } from '../../utils/search';
import { CollectionIcon, SetCover } from './Cover';
import { cn } from '@/lib/utils';
import { CollectionLayoutToggle } from './CollectionLayoutToggle';
import { useCollectionLayout } from '../../hooks/useCollectionLayout';
import { indexCards } from '../../store/cardSelectors';

const MAX_CARDS = 30;

interface GlobalSearchProps {
  onClose: () => void;
  onNavigateSet: (id: string) => void;
  onNavigateCard: (setId: string, cardId: string) => void;
  onNavigateFolder: (id: string) => void;
}
export const GlobalSearch: React.FC<GlobalSearchProps> = ({
  onClose,
  onNavigateSet,
  onNavigateCard,
  onNavigateFolder,
}) => {
  const { layout } = useCollectionLayout();
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const [selected, setSelected] = useState(0);
  const id = useId();
  const sets = useFlashcardStore((state) => state.sets);
  const folders = useFlashcardStore((state) => state.folders);
  const cards = useFlashcardStore((state) => state.cards);
  const results = useMemo(() => {
    const q = deferred.trim().toLocaleLowerCase('ko-KR');
    const snippets = new Map<string, string>();
    const matchingCards: { card: (typeof cards)[number]; index: number; term: string; definition: string }[] = [];
    if (q)
      for (const [, setCards] of indexCards(cards).bySet)
        setCards.forEach((card, index) => {
          const term = richTextToText(card.termRichText).trim();
          const definition = richTextToText(card.definitionRichText).trim();
          const text = `${term} ${definition}`;
          if (!text.toLocaleLowerCase('ko-KR').includes(q)) return;
          if (!snippets.has(card.setId)) snippets.set(card.setId, text);
          matchingCards.push({ card, index, term, definition });
        });
    const setTitles = new Map(sets.map((cardSet) => [cardSet.id, cardSet.title]));
    const setRecency = new Map(sets.map((cardSet) => [cardSet.id, cardSet.updatedAt]));
    const matchingSets = sets
      .filter(
        (cardSet) =>
          !q ||
          `${cardSet.title} ${cardSet.description || ''}`.toLocaleLowerCase('ko-KR').includes(q) ||
          snippets.has(cardSet.id)
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
    const matchingFolders = q
      ? folders.filter((folder) =>
          `${folder.title} ${folder.description || ''}`.toLocaleLowerCase('ko-KR').includes(q)
        )
      : [];
    const cardItems = matchingCards
      .filter(({ card }) => setTitles.has(card.setId))
      // Most recently edited sets first; within a set, keep the set's own card order.
      .sort((a, b) => setRecency.get(b.card.setId)! - setRecency.get(a.card.setId)! || a.card.setId.localeCompare(b.card.setId) || a.index - b.index);
    return {
      total: matchingSets.length + matchingFolders.length + cardItems.length,
      cardTotal: cardItems.length,
      items: [
        ...matchingSets.slice(0, 10).map((cardSet) => ({
          id: cardSet.id,
          type: 'set' as const,
          title: cardSet.title,
          description:
            snippets.get(cardSet.id)?.slice(0, 120) ||
            `${folders.find((folder) => folder.id === cardSet.folderId)?.title || '미분류'} · 학습 세트`,
        })),
        ...matchingFolders.slice(0, 5).map((folder) => ({
          id: folder.id,
          type: 'folder' as const,
          title: folder.title,
          description: folder.description || '내 폴더',
        })),
        ...cardItems.slice(0, MAX_CARDS).map(({ card, index, term, definition }) => ({
          id: card.id,
          setId: card.setId,
          type: 'card' as const,
          title: term || '내용 없음',
          description: `${setTitles.get(card.setId)} · ${String(index + 1).padStart(2, '0')}${definition ? ` · ${definition.slice(0, 120)}` : ''}`,
        })),
      ],
    };
  }, [deferred, sets, folders, cards]);
  useEffect(() => setSelected(0), [deferred]);
  const active = Math.min(selected, Math.max(0, results.items.length - 1));
  useEffect(() => {
    document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, id]);
  const open = (index: number) => {
    const item = results.items[index];
    if (!item) return;
    onClose();
    if (item.type === 'set') onNavigateSet(item.id);
    else if (item.type === 'card') onNavigateCard(item.setId, item.id);
    else onNavigateFolder(item.id);
  };
  return (
    <Modal
      isOpen
      onClose={onClose}
      title="검색"
      icon={<Search className="h-5 w-5 text-primary" />}
      maxWidth="xl"
    >
      <div className="relative">
        <Input
          autoFocus
          role="combobox"
          aria-label="세트, 폴더, 카드 내용 검색"
          aria-autocomplete="list"
          aria-controls={`${id}-results`}
          aria-expanded={true}
          aria-activedescendant={results.items.length ? `${id}-${active}` : undefined}
          placeholder="세트 이름부터 카드 속 한 단어까지"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              setSelected((index) =>
                Math.max(
                  0,
                  Math.min(results.items.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1))
                )
              );
            } else if (event.key === 'Enter') {
              event.preventDefault();
              open(active);
            }
          }}
          leftIcon={<Search className="h-4 w-4" />}
          className="h-12 pr-11"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="검색어 지우기"
            className="absolute right-2 top-2 rounded-lg p-2 text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <div className="mb-3 mt-5 flex items-center justify-between gap-3">
        <p role="status" className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
          {deferred.trim() ? `검색 결과 ${results.total}개` : '최근 수정한 학습 세트'}
        </p>
        <CollectionLayoutToggle />
      </div>
      {!results.items.length && (
        <div className="py-9 text-center">
          <Search className="mx-auto mb-3 h-8 w-8 text-muted-foreground/40" />
          <p className="text-sm font-semibold">
            {query.trim() ? '검색 결과가 없어요' : '아직 학습 자료가 없어요'}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            {query.trim()
              ? '다른 단어나 더 짧은 검색어로 찾아보세요.'
              : '세트를 만들면 이곳에서 빠르게 찾을 수 있어요.'}
          </p>
        </div>
      )}
      <div
        id={`${id}-results`}
        role="listbox"
        aria-label="학습 자료 검색 결과"
        aria-busy={query !== deferred}
        className={cn('max-h-[min(52dvh,440px)] overflow-y-auto', layout === 'grid' ? 'grid gap-2 sm:grid-cols-2' : 'flex flex-col gap-1')}
      >
        {results.items.map((item, index) => {
          const firstCard = item.type === 'card' && results.items[index - 1]?.type !== 'card';
          return (
            <React.Fragment key={`${item.type}:${item.id}`}>
            {firstCard && (
              <p role="presentation" className="col-span-full mt-3 px-2.5 text-xs font-semibold text-muted-foreground first:mt-0">
                카드 {results.cardTotal}장
              </p>
            )}
            <button
              id={`${id}-${index}`}
              type="button"
              role="option"
              aria-selected={active === index}
              onMouseMove={() => setSelected(index)}
              onFocus={() => setSelected(index)}
              onClick={() => open(index)}
              className={cn(
                'flex w-full items-center gap-3 rounded-control p-2.5 text-left transition-colors',
                active === index ? 'bg-muted' : 'hover:bg-muted/60'
              )}
            >
              {item.type === 'folder' ? (
                <CollectionIcon kind="folder" size={44} />
              ) : item.type === 'card' ? (
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                  <FileText className="h-5 w-5" />
                </span>
              ) : (
                <SetCover id={item.id} title={item.title} className="h-11 w-11 rounded-xl text-base" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{item.title}</span>
                <span className="mt-1 block truncate text-xs text-muted-foreground">
                  {item.description}
                </span>
              </span>
              <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
            </button>
            </React.Fragment>
          );
        })}
      </div>
      {results.total > results.items.length && (
        <p className="mt-3 text-xs text-muted-foreground">
          검색어를 더 입력하면 결과를 좁힐 수 있어요.
        </p>
      )}
      <div className="mt-5 flex flex-wrap justify-between gap-2 border-t border-border pt-4 text-[11px] text-muted-foreground">
        <span>↑ ↓ 선택 · Enter 열기 · Esc 닫기</span>
        <span>폴더와 카드 본문도 검색해요</span>
      </div>
    </Modal>
  );
};
