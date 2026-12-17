import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { averageFamiliarity, familiarityLevel } from '@flashcards/types';
import { sortSets } from '../core/content';
import type { CardSet } from '../core/types';
import { store, useStore } from '../platform/runtime';
import { coverColor, coverGlyph } from './cover';
import { Icon } from './Icon';
import { Button, attempt } from './kit';
import type { Navigation } from './navigation';
import { radius, useThemedStyles, useUI, type Palette } from './theme';
import { Text } from './Typography';

type Tally = { total: number; familiar: number; scoreSum: number };

const average = (tally: Tally) => (tally.total ? Math.round(tally.scoreSum / tally.total) : 0);

const sampleCards = [
  ['Where is the nearest station?', '가장 가까운 역이 어디인가요?'],
  ['Could I see the menu, please?', '메뉴를 볼 수 있을까요?'],
  ['I would like to check in.', '체크인하고 싶어요.'],
  ['How much is this?', '이것은 얼마인가요?'],
  ['Can I pay by card?', '카드로 결제할 수 있나요?'],
  ['Thank you for your help.', '도와주셔서 감사합니다.'],
];

/** Picks the set to continue: the last studied one, else the newest set with cards left to learn. */
export function continueSet(sets: CardSet[], tallies: Map<string, Tally>, lastStudiedSetId?: string) {
  const has = (set: CardSet) => (tallies.get(set.id)?.total ?? 0) > 0;
  const left = (set: CardSet) => { const t = tallies.get(set.id); return t ? t.total - t.familiar : 0; };
  const recent = sortSets(sets, 'date-desc');
  const last = sets.find(set => set.id === lastStudiedSetId && has(set));
  return { set: last ?? recent.find(set => left(set) > 0) ?? recent.find(has), resumed: Boolean(last) };
}

/** The "today" tab: one clear next step, recent sets and overall progress. */
export function Dashboard({ nav }: { nav: Navigation }) {
  const { colors, s, dark } = useUI();
  const styles = useThemedStyles(createStyles);
  const { cards, sets, user, preferences } = useStore();
  const [creatingSample, setCreatingSample] = useState(false);
  const tallies = useMemo(() => {
    const result = new Map<string, Tally>();
    for (const card of cards) {
      const tally = result.get(card.setId) ?? { total: 0, familiar: 0, scoreSum: 0 };
      tally.total++;
      tally.scoreSum += card.familiarity ?? 0;
      if (familiarityLevel(card.familiarity) === 'familiar') tally.familiar++;
      result.set(card.setId, tally);
    }
    return result;
  }, [cards]);
  const recentSets = useMemo(() => sortSets(sets, 'date-desc'), [sets]);
  const { set: current, resumed } = continueSet(sets, tallies, preferences.lastStudiedSetId);
  const familiarCount = cards.filter(card => familiarityLevel(card.familiarity) === 'familiar').length;
  const overall = averageFamiliarity(cards);
  const hero = dark
    ? { bg: colors.pale, ink: colors.ink, muted: colors.muted, track: colors.accentBorder, bar: colors.primary }
    : { bg: colors.ink, ink: colors.card, muted: '#B9BAC9', track: '#3A3B52', bar: '#A5B4FC' };

  const createSample = () => {
    setCreatingSample(true);
    void attempt(async () => {
      const id = await store.saveSet(undefined, {
        title: '하루 6개, 여행 영어',
        description: '여행에서 바로 쓰는 표현으로 첫 학습을 시작해 보세요.',
      }, sampleCards.map(([front, back]) => ({ termRichText: `<p>${front}</p>`, definitionRichText: `<p>${back}</p>` })));
      nav.go({ type: 'set', setId: id });
    }).finally(() => setCreatingSample(false));
  };

  const today = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date());
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[s.page, { gap: 24, paddingBottom: 96 }]}>
      <View style={{ gap: 4, paddingTop: 8 }}>
        <Text style={[s.muted, { fontWeight: '500' }]}>{user?.displayName ? `${user.displayName}님 · ${today}` : today}</Text>
        <Text accessibilityRole="header" style={s.title}>오늘의 학습</Text>
      </View>

      {current ? (() => {
        const tally = tallies.get(current.id)!;
        const left = tally.total - tally.familiar;
        const percent = average(tally);
        return (
          <View style={[styles.hero, { backgroundColor: hero.bg }]}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${current.title} 세트 열기`} onPress={() => nav.go({ type: 'set', setId: current.id })}
              style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={{ fontSize: 12, fontWeight: '600', color: hero.muted }}>{resumed ? '이어서 학습' : '오늘 시작해 볼 세트'}</Text>
                <Text numberOfLines={2} style={{ fontSize: 21, lineHeight: 28, fontWeight: '700', letterSpacing: -0.4, color: hero.ink }}>{current.title}</Text>
                <Text numberOfLines={2} style={{ fontSize: 13, color: hero.muted }}>{left ? `${tally.total}장 중 ${left}장 남았어요` : `${tally.total}장 모두 익숙해졌어요`}</Text>
              </View>
              <View style={[styles.heroCover, { backgroundColor: coverColor(current.id, dark) }]}>
                <Text style={{ fontSize: 17, fontWeight: '700', color: colors.ink }}>{coverGlyph(current.title)}</Text>
              </View>
            </Pressable>
            <View accessibilityRole="progressbar" accessibilityLabel="세트 친숙도" accessibilityValue={{ min: 0, max: 100, now: percent }} style={[styles.bar, { backgroundColor: hero.track }]}>
              <View style={{ width: `${percent}%`, height: '100%', borderRadius: radius.pill, backgroundColor: hero.bar }} />
            </View>
            <Pressable accessibilityRole="button" onPress={() => nav.go({ type: 'study', setId: current.id })}
              style={({ pressed }) => [styles.heroButton, { backgroundColor: hero.ink, opacity: pressed ? 0.85 : 1 }]}>
              <Icon name={left ? 'play' : 'rotate'} size={18} color={hero.bg} />
              <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 16, fontWeight: '700', color: hero.bg }}>{left ? '계속하기' : '다시 복습하기'}</Text>
            </Pressable>
          </View>
        );
      })() : (
        <View style={[s.box, { gap: 14, padding: 20 }]}>
          <View style={{ gap: 4 }}>
            <Text style={s.h2}>{sets.length ? '카드를 채우면 바로 학습할 수 있어요' : '첫 세트를 만들어 볼까요?'}</Text>
            <Text style={s.muted}>{sets.length ? '질문과 답을 입력해 세트를 완성해 보세요.' : '여행 영어 6장으로 가볍게 사용법을 익힐 수도 있어요.'}</Text>
          </View>
          {sets.length ? (
            <Button title="세트 열기" icon="book" onPress={() => nav.go({ type: 'set', setId: recentSets[0].id })} />
          ) : (
            <>
              <Button title="샘플 세트로 시작하기" icon="sparkles" busy={creatingSample} onPress={createSample} />
              <Button title="새 세트 만들기" tone="secondary" icon="plus" onPress={() => nav.go({ type: 'edit-set' })} />
            </>
          )}
        </View>
      )}

      {recentSets.length > 0 && (
        <View style={{ gap: 12 }}>
          <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'nowrap' }]}>
            <Text accessibilityRole="header" numberOfLines={1} style={[s.h2, { flex: 1 }]}>최근 세트</Text>
            <Pressable accessibilityRole="button" onPress={() => nav.go({ type: 'all-sets' })} style={{ minHeight: 44, justifyContent: 'center', paddingLeft: 8 }}>
              <Text numberOfLines={1} style={[s.label, { color: colors.primary, fontSize: 13 }]}>전체 보기</Text>
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}>
            {recentSets.slice(0, 8).map(set => {
              const tally = tallies.get(set.id) ?? { total: 0, familiar: 0, scoreSum: 0 };
              const percent = average(tally);
              return (
                <Pressable key={set.id} accessibilityRole="button" accessibilityLabel={`${set.title}, 카드 ${tally.total}장, 친숙도 ${percent}점`}
                  onPress={() => nav.go({ type: 'set', setId: set.id })} style={({ pressed }) => [styles.tile, { opacity: pressed ? 0.7 : 1 }]}>
                  <View style={[styles.tileCover, { backgroundColor: coverColor(set.id, dark) }]}>
                    <Text style={{ fontSize: 22, fontWeight: '700', color: colors.ink }}>{coverGlyph(set.title)}</Text>
                  </View>
                  <Text numberOfLines={2} style={[s.text, { fontSize: 14, lineHeight: 20, fontWeight: '600' }]}>{set.title}</Text>
                  <Text style={s.caption}>{tally.total}장 · 친숙도 {percent}점</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}

      {cards.length > 0 && (
        <View style={[s.box, { gap: 12 }]}>
          <View style={[s.row, { justifyContent: 'space-between', flexWrap: 'nowrap' }]}>
            <View style={{ gap: 2, flex: 1 }}>
              <Text style={s.muted}>평균 친숙도</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[s.h2, { fontSize: 20 }]}>{familiarCount} / {cards.length}장 익숙함</Text>
            </View>
            <Text style={[s.h2, { color: colors.success, flexShrink: 0 }]}>{overall}점</Text>
          </View>
          <View style={[styles.bar, { backgroundColor: colors.track }]}>
            <View style={{ width: `${overall}%`, height: '100%', borderRadius: radius.pill, backgroundColor: colors.success }} />
          </View>
          <Text style={s.caption}>세트 {sets.length}개</Text>
        </View>
      )}
    </ScrollView>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    hero: { borderRadius: 28, padding: 22, gap: 18 },
    heroCover: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    heroButton: { minHeight: 52, borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
    bar: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
    tile: { width: 148, gap: 6 },
    tileCover: { height: 100, borderRadius: 20, padding: 14, justifyContent: 'flex-end', marginBottom: 2 },
  });
