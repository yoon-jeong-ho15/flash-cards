import { radius, useUI, useThemedStyles, type Palette } from './theme';
import { Text } from './Typography';
import * as Haptics from 'expo-haptics';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { Card, CardInput } from "../core/types";
import { folderCards, orderedCards, orderedFolderCards, plainText } from "../core/content";
import { TODAY_BUNDLE_LABEL, averageFamiliarity, type TodayBundleKind } from "@flashcards/types";
import { markAgain, reconcileSession, startSession, stepSession, todayCards } from "../core/study";

export interface TodaySource {
  bundle: TodayBundleKind;
  ids: string[];
}
import { offsetAfterTouch, type ScrollMetrics } from "../core/studyScroll";
import { store, useStore } from "../platform/runtime";
import { Button, NoticeDialog, Sheet, confirm, familiarityColors, showError, useBusyAction } from "./kit";
import Svg, { Circle } from "react-native-svg";
import { CardComposer, type ComposerHandle } from "./CardComposer";
import { StudyFontSettingsModal } from "./DisplaySettings";
import { Icon } from "./Icon";
import { StudyCard, type StudyCardHandle } from "./StudyCard";

function EditCard({ card, onClose }: { card: Card; onClose: () => void }) {
  const [value, setValue] = useState<CardInput>(card);
  const [base] = useState(() => ({ contentVersion: card.contentVersion }));
  const [busy, run] = useBusyAction();
  const editor = useRef<ComposerHandle>(null);
  return (
    <Sheet title="학습 중 카드 수정" onClose={onClose}>
      <CardComposer ref={editor} card={value} onChange={setValue} />
      <Button
        title="수정 저장"
        icon="save"
        busy={busy}
        onPress={() => {
          void run(async () => {
            if (!editor.current) throw new Error("편집기를 불러오는 중입니다.");
            const next = await editor.current.flush();
            await store.updateCard(card.id, next, base);
            onClose();
          });
        }}
      />
      <Button
        title="카드 삭제"
        icon="trash"
        tone="danger"
        disabled={busy}
        onPress={() =>
          confirm(
            "현재 카드를 삭제할까요?",
            "세트에서도 이 카드가 삭제됩니다.",
            async () => {
              await store.deleteCard(card.id);
              onClose();
            },
          )
        }
      />
    </Sheet>
  );
}
export function Study({
  setId,
  folderId,
  today,
  nextStep,
  shuffle: shuffleOption = folderId !== undefined,
  unfamiliarOnly,
  onExit,
}: {
  setId?: string;
  folderId?: string;
  /** Today's bundle: these cards in this order, across sets. Replaces setId/folderId. */
  today?: TodaySource;
  /** The bundle's next step, shown as the main action when studying is done. */
  nextStep?: { label: string; onPress: () => void };
  shuffle?: boolean;
  unfamiliarOnly?: boolean;
  onExit: () => void;
}) {
  const { colors, s } = useUI();
  const study = useThemedStyles(createStyles);
  const { sets, cards, folders, preferences } = useStore();
  const shuffle = today ? false : shuffleOption;
  const todayKey = today?.ids.join("\n");
  const cardSet = sets.find((d) => d.id === setId);
  const source = today
    ? { title: TODAY_BUNDLE_LABEL[today.bundle] }
    : folderId !== undefined ? folders.find((f) => f.id === folderId) : cardSet;
  const backLabel = today ? "오늘로 돌아가기" : folderId !== undefined ? "폴더로 돌아가기" : "세트로 돌아가기";
  const acrossSets = today !== undefined || folderId !== undefined;
  const own = useMemo(
    () =>
      todayKey !== undefined
        ? todayCards(cards, todayKey.split("\n"))
        : folderId !== undefined
        ? shuffle
          ? folderCards(cards, sets, folderId)
          : orderedFolderCards(
              cards,
              sets,
              folderId,
              preferences.folderSetSort,
            )
        : orderedCards(cards, setId ?? ""),
    [cards, sets, setId, folderId, todayKey, shuffle, preferences.folderSetSort],
  );
  const [session, setSession] = useState(() =>
    startSession(
      own,
      shuffle,
      folderId === undefined && !today && Boolean(unfamiliarOnly),
    ),
  );
  const [editing, setEditing] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [controlsLocked, setControlsLocked] = useState(false);
  const [cardTouchActive, setCardTouchActive] = useState(false);
  const cardView = useRef<StudyCardHandle>(null);
  const pageScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const pagePosition = useRef<ScrollMetrics>({ y: 0, height: 0, content: 0 });
  const setCardTouch = useCallback((active: boolean) => {
    pageScroll.current?.setNativeProps({ scrollEnabled: !active });
    setCardTouchActive(active);
  }, []);
  const scrollPageBy = (dy: number, animated: boolean) => {
    const page = pagePosition.current;
    const y = offsetAfterTouch(page, dy);
    if (y === page.y) return;
    page.y = y;
    pageScroll.current?.scrollTo({ y, animated });
  };
  useEffect(() => {
    if (setId !== undefined)
      void store.setPreferences({ lastStudiedSetId: setId }).catch(showError);
  }, [setId]);
  useEffect(() => {
    setSession((previous) => reconcileSession(previous, own));
  }, [own]);
  const current = own.find((c) => c.id === session.ids[session.index]);
  const currentSet = sets.find((d) => d.id === current?.setId);
  const againCards = own.filter((c) => session.again.includes(c.id));
  const againCount = againCards.length;
  const averageScore = averageFamiliarity(own);
  if (!source)
    return (
      <NoticeDialog
        title={
          folderId !== undefined
            ? "폴더를 찾을 수 없어요"
            : "세트를 찾을 수 없어요"
        }
        buttons={[{ text: "학습 나가기", onPress: onExit }]}
      />
    );
  if (!own.length)
    return (
      <NoticeDialog
        title="학습할 카드가 없어요"
        message={`'${source.title}' ${folderId !== undefined ? "폴더 안의 세트에" : "세트에"} 카드를 추가해 주세요.`}
        buttons={[{ text: backLabel, onPress: onExit }]}
      />
    );
  const restart = (againOnly: boolean) => {
    const latest = store.getState();
    const target =
      today
        ? todayCards(latest.cards, today.ids)
        : folderId !== undefined
        ? shuffle
          ? folderCards(latest.cards, latest.sets, folderId)
          : orderedFolderCards(
              latest.cards,
              latest.sets,
              folderId,
              latest.preferences.folderSetSort,
            )
        : orderedCards(latest.cards, setId ?? "");
    setSession(
      startSession(
        target,
        shuffle,
        false,
        againOnly ? session.round + 1 : 1,
        againOnly ? session.again : undefined,
      ),
    );
  };
  if (session.finished || !current) {
    const complete = againCount === 0;
    return (
      <ScrollView contentContainerStyle={[s.page, { paddingTop: 40, gap: 24 }]}>
        <View style={{ alignItems: "center", gap: 18 }}>
          <ResultRing percent={Math.min(100, Math.max(0, averageScore))} label={`${averageScore}점`} caption="친숙도" stroke={familiarityColors(colors, averageScore).color} />
          <View style={{ alignItems: "center", gap: 6 }}>
            <Text style={s.label}>
              {source.title} · {session.round}회차
            </Text>
            <Text style={[s.title, { textAlign: "center" }]}>
              {complete ? "끝까지 살펴봤어요!" : "학습을 마쳤어요"}
            </Text>
            <Text style={[s.muted, { textAlign: "center" }]}>
              {complete
                ? `전체 ${session.ids.length}장을 살펴봤어요.`
                : `전체 ${session.ids.length}장 중 ${againCount}장을 다시 보기로 표시했어요.`}
            </Text>
          </View>
        </View>
        <View style={[s.row, { flexWrap: "nowrap", gap: 10 }]}>
          <View style={study.stat}>
            <Text style={s.muted}>친숙도</Text>
            <Text style={[s.h2, { fontSize: 20, color: familiarityColors(colors, averageScore).color }]}>{averageScore}점</Text>
          </View>
          <View style={study.stat}>
            <Text style={s.muted}>다시 볼 카드</Text>
            <Text style={[s.h2, { fontSize: 20, color: colors.warm }]}>{againCount}장</Text>
          </View>
        </View>
        {againCount > 0 && (
          <View style={{ gap: 10 }}>
            <Text accessibilityRole="header" style={s.h2}>다시 볼 카드</Text>
            <View style={study.reviewList}>
              {againCards.slice(0, 5).map((card, index) => (
                <View key={card.id} style={[study.reviewRow, index > 0 && study.reviewDivider]}>
                  <View style={study.reviewDot} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text numberOfLines={1} style={[s.text, { fontWeight: "600" }]}>
                      {plainText(card.termRichText) || "내용 없음"}
                    </Text>
                    <Text numberOfLines={1} style={s.muted}>
                      {plainText(card.definitionRichText)}
                    </Text>
                  </View>
                </View>
              ))}
              {againCount > 5 && (
                <Text style={[s.caption, { padding: 12, textAlign: "center" }]}>
                  외 {againCount - 5}장
                </Text>
              )}
            </View>
          </View>
        )}
        <View style={{ gap: 10 }}>
          {nextStep && <Button title={nextStep.label} icon="play" onPress={nextStep.onPress} />}
          <Button
            title="다시 볼 카드만 다시 학습"
            icon="rotate"
            tone={nextStep ? "secondary" : undefined}
            disabled={againCount === 0}
            onPress={() => restart(true)}
          />
          <Button
            title="전체 카드 다시 학습"
            icon="rotate"
            tone="secondary"
            disabled={!own.length}
            onPress={() => restart(false)}
          />
          {Boolean(current) && (
            <Button
              title="현재 카드로 돌아가기"
              icon="back"
              tone="secondary"
              onPress={() =>
                setSession((previous) => ({ ...previous, finished: false }))
              }
            />
          )}
          <Button
            title={backLabel}
            icon="back"
            tone="secondary"
            onPress={onExit}
          />
        </View>
      </ScrollView>
    );
  }
  const last = session.index === session.ids.length - 1;
  const navigate = (delta: -1 | 1, sourceId: string) => {
    void Haptics.selectionAsync().catch(() => {});
    setSession((previous) =>
      !previous.finished && previous.ids[previous.index] === sourceId
        ? stepSession(previous, delta)
        : previous,
    );
  };
  const again = () => {
    if (editing || settingsOpen || controlsLocked) return;
    const id = current.id;
    void Haptics.selectionAsync().catch(() => {});
    setSession((previous) =>
      !previous.finished && previous.ids[previous.index] === id
        ? markAgain(previous, id)
        : previous,
    );
  };
  return (
    <>
      <ScrollView
        ref={pageScroll}
        scrollEnabled={!cardTouchActive}
        scrollEventThrottle={16}
        onScroll={(event) => {
          pagePosition.current.y = event.nativeEvent.contentOffset.y;
        }}
        onLayout={(event) => {
          pagePosition.current.height = event.nativeEvent.layout.height;
        }}
        onContentSizeChange={(_, height) => {
          pagePosition.current.content = height;
        }}
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={study.bar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="학습 나가기"
            onPress={onExit}
            style={study.smallButton}
          >
            <Icon name="close" size={22} color={colors.ink} />
          </Pressable>
          <View
            accessibilityRole="progressbar"
            accessibilityLabel="학습 진행"
            accessibilityValue={{ min: 0, max: session.ids.length, now: session.index + 1 }}
            style={study.track}
          >
            <View style={[study.trackFill, { width: `${((session.index + 1) / session.ids.length) * 100}%` }]} />
          </View>
          <Text accessibilityLiveRegion="polite" numberOfLines={1} style={study.badge}>
            카드 {session.index + 1}/{session.ids.length}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="학습 설정"
            disabled={editing}
            onPress={() => setSettingsOpen(true)}
            style={study.smallButton}
          >
            <Icon name="settings" size={20} color={colors.icon} />
          </Pressable>
        </View>
        <View style={[s.row, study.meta]}>
          <Text numberOfLines={1} style={[s.label, { flex: 1 }]}>
            {source.title} · {today ? "오늘의 학습" : shuffle ? "랜덤" : "순서대로"} · {session.round}회차
          </Text>
          <Text numberOfLines={1} style={[s.label, { color: colors.warm, flexShrink: 0 }]}>다시 볼 카드 {againCount}장</Text>
        </View>
        <View style={study.page}>
          {acrossSets && currentSet && (
            <Text numberOfLines={1} style={[s.label, { marginBottom: 10 }]}>
              현재 세트: {currentSet.title}
            </Text>
          )}
          <View style={{ flex: 1 }}>
          <View pointerEvents="none" style={[study.stackLayer, { left: 24, right: 24, top: 18, bottom: -16, opacity: 0.45 }]} />
          <View pointerEvents="none" style={[study.stackLayer, { left: 12, right: 12, top: 9, bottom: -8, opacity: 0.7 }]} />
          <StudyCard
            ref={cardView}
            card={current}
            flipped={session.flipped}
            round={session.round}
            isFirst={session.index === 0}
            isLast={last}
            disabled={editing || settingsOpen}
            onEdit={() => setEditing(true)}
            onFlip={() => setSession((previous) =>
              !previous.finished && previous.ids[previous.index] === current.id
                ? { ...previous, flipped: !previous.flipped }
                : previous,
            )}
            onNavigate={navigate}
            onControlsLockedChange={setControlsLocked}
            onTouchActiveChange={setCardTouch}
            onVerticalOverflow={scrollPageBy}
          />
          </View>
        </View>
        <View style={study.dock}>
          <View
            style={[
              s.row,
              { justifyContent: "space-between", flexWrap: "nowrap" },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="이전 카드"
              disabled={session.index === 0 || controlsLocked}
              onPress={() => cardView.current?.navigate(-1)}
              style={[
                study.navButton,
                { opacity: session.index === 0 ? 0.3 : 1 },
              ]}
            >
              <Icon name="back" size={20} color={colors.icon} />
            </Pressable>
            <Text numberOfLines={2} style={[s.caption, { flex: 1, textAlign: "center" }]}>
              카드를 옆으로 밀어서 넘길 수 있어요
            </Text>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={last ? "학습 결과 보기" : "다음 카드"}
              disabled={controlsLocked}
              onPress={() => cardView.current?.navigate(1)}
              style={study.navButton}
            >
              <Icon name="arrow" size={20} color={colors.icon} />
            </Pressable>
          </View>
          <Button
            title="다시 볼게요"
            icon="rotate"
            tone="secondary"
            disabled={controlsLocked}
            onPress={again}
          />
        </View>
      </ScrollView>
      {editing && <EditCard card={current} onClose={() => setEditing(false)} />}
      {settingsOpen && (
        <StudyFontSettingsModal onClose={() => setSettingsOpen(false)} />
      )}
    </>
  );
}
export function ResultRing({ percent, label, caption = "기억", stroke }: { percent: number; label: string; caption?: string; stroke?: string }) {
  const { colors, s } = useUI();
  const r = 54;
  const circumference = 2 * Math.PI * r;
  return (
    <View
      accessible
      accessibilityLabel={`${caption === "기억" ? "기억한 카드" : caption} ${label}, ${percent}%`}
      style={{ width: 132, height: 132, alignItems: "center", justifyContent: "center" }}
    >
      <Svg width={132} height={132} viewBox="0 0 132 132" style={{ position: "absolute" }}>
        <Circle cx={66} cy={66} r={r} fill="none" stroke={colors.track} strokeWidth={12} />
        {percent > 0 && (
          <Circle
            cx={66}
            cy={66}
            r={r}
            fill="none"
            stroke={stroke ?? colors.success}
            strokeWidth={12}
            strokeLinecap="round"
            strokeDasharray={`${(circumference * percent) / 100} ${circumference}`}
            transform="rotate(-90 66 66)"
          />
        )}
      </Svg>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} style={[s.title, { fontSize: 28, maxWidth: 88, textAlign: "center" }]}>{label}</Text>
      <Text style={s.caption}>{caption}</Text>
    </View>
  );
}
const createStyles = (colors: Palette) => StyleSheet.create({
  track: {
    flex: 1,
    height: 6,
    borderRadius: 99,
    backgroundColor: colors.track,
    overflow: "hidden",
  },
  trackFill: { height: "100%", borderRadius: 99, backgroundColor: colors.primary },
  meta: { paddingHorizontal: 20, flexWrap: "nowrap" },
  stackLayer: { position: "absolute", borderRadius: 28, backgroundColor: colors.card },
  stat: { flex: 1, backgroundColor: colors.card, borderRadius: radius.card, padding: 14, gap: 2 },
  reviewList: { backgroundColor: colors.card, borderRadius: radius.card, overflow: "hidden" },
  reviewRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  reviewDivider: { borderTopWidth: 1, borderColor: colors.border },
  reviewDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.warm },
  bar: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  badge: {
    borderRadius: 10,
    backgroundColor: colors.pale,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 11,
    fontWeight: "700",
    color: colors.primary,
    overflow: "hidden",
    flexShrink: 0,
  },
  page: {
    flex: 1,
    minHeight: 240,
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 24,
  },
  smallButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  dock: {
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
    paddingHorizontal: 20,
    paddingBottom: 14,
    gap: 10,
  },
  navButton: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
});
