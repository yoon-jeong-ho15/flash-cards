import React from 'react';
import { ScrollView, View } from 'react-native';
import { travelSample } from '@flashcards/shared';
import { sortSets } from '../core/content';
import { store, useStore } from '../platform/runtime';
import { Button, useBusyAction } from './kit';
import { useActiveLibrary } from './useActiveLibrary';
import type { Navigation } from './navigation';
import { useUI } from './theme';
import { Text } from './Typography';
import { TodayBundles } from './TodayBundles';

/** The "today" tab: today's reviews and new cards, or the first step while there are no cards. */
export function Dashboard({ nav }: { nav: Navigation }) {
  const { s } = useUI();
  const { user } = useStore();
  const { cards, sets } = useActiveLibrary();
  const [creatingSample, runSample] = useBusyAction();

  const createSample = () => {
    void runSample(async () => {
      const id = await store.saveSet(undefined, { title: travelSample.title, description: travelSample.description }, travelSample.cards);
      nav.go({ type: 'set', setId: id });
    });
  };

  const today = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date());
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[s.page, { flexGrow: 1, gap: 16, paddingBottom: 16 }]}>
      <View style={{ gap: 4, paddingTop: 8 }}>
        <Text style={[s.muted, { fontWeight: '500' }]}>{user?.displayName ? `${user.displayName}님 · ${today}` : today}</Text>
        <Text accessibilityRole="header" style={s.title}>오늘의 학습</Text>
      </View>

      {cards.length > 0 ? (
        <TodayBundles nav={nav} />
      ) : (
        <View style={[s.box, { gap: 14, padding: 20 }]}>
          <View style={{ gap: 4 }}>
            <Text style={s.h2}>{sets.length ? '카드를 채우면 바로 학습할 수 있어요' : '첫 세트를 만들어 볼까요?'}</Text>
            <Text style={s.muted}>{sets.length ? '질문과 답을 입력해 세트를 완성해 보세요.' : '여행 영어 6장으로 가볍게 사용법을 익힐 수도 있어요.'}</Text>
          </View>
          {sets.length ? (
            <Button title="세트 열기" icon="book" onPress={() => nav.go({ type: 'set', setId: sortSets(sets, 'date-desc')[0].id })} />
          ) : (
            <>
              <Button title="샘플 세트로 시작하기" icon="sparkles" busy={creatingSample} onPress={createSample} />
              <Button title="새 세트 만들기" tone="secondary" icon="plus" onPress={() => nav.go({ type: 'edit-set' })} />
            </>
          )}
        </View>
      )}
    </ScrollView>
  );
}
