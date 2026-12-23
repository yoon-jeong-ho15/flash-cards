import React, { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { CardActionsSheet } from "./CardActionsSheet";
import { CardComposer } from "./CardComposer";
import { CardOrderSheet } from "./CardOrderSheet";
import { CardOutline } from "./CardOutline";
import { Icon } from "./Icon";
import { Button, NoticeDialog } from "./kit";
import { SetDetailsFields } from "./SetDetailsFields";
import { ChangedElsewhereNotice, StoredDraftNotice } from "./SetEditorNotices";
import { useUI } from "./theme";
import { Text } from "./Typography";
import { useSetEditor, type SetEditorOptions, type SetEditorState } from "./useSetEditor";

export function SetEditor(props: SetEditorOptions) {
  const { s } = useUI();
  const { setId, onClose } = props;
  const editor = useSetEditor(props);
  const { draft, draftError, busy } = editor;
  if (editor.deleted)
    return (
      <NoticeDialog
        title="세트가 삭제되었습니다"
        message="작성하던 내용은 이 계정의 임시 저장본으로 유지됩니다."
        buttons={[{ text: "돌아가기", onPress: onClose }]}
      />
    );
  if (editor.storedDraft)
    return (
      <StoredDraftNotice
        draft={editor.storedDraft}
        onRestore={editor.restoreDraft}
        onDiscard={editor.discardStoredDraft}
        onClose={onClose}
      />
    );
  if (!editor.ready)
    return (
      <View style={s.page}>
        <Text style={s.muted}>
          {draftError || "임시 저장본을 확인하고 있어요…"}
        </Text>
        {draftError && (
          <Button
            title="임시 저장 확인 다시 시도"
            icon="sync"
            onPress={() => { void editor.retryReadDraft(); }}
          />
        )}
      </View>
    );
  return (
    <>
      <ScrollView
        contentContainerStyle={s.page}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <View style={{ gap: 5 }}>
          <Text style={s.title}>
            {setId ? "세트 편집" : "새 세트"}
          </Text>
        </View>
        <Text
          accessibilityLiveRegion="polite"
          style={draftError ? s.error : s.muted}
        >
          {draftError || (editor.savedAt ? "임시 저장됨" : "자동 저장")}
        </Text>
        {editor.changedElsewhere && (
          <ChangedElsewhereNotice busy={busy} onReload={editor.reloadOriginal} onOverwrite={editor.overwrite} />
        )}
        <SetDetailsFields draft={draft} onChange={editor.change} />
        <CardsSection editor={editor} />
        <Text style={[s.muted, { textAlign: "center", fontSize: 11 }]}>
          빈 카드는 저장하지 않습니다.
        </Text>
      </ScrollView>
      <View style={[s.dock, s.row, { flexWrap: "nowrap" }]}>
        <View style={{ flex: 1 }}>
          <Button
            title="카드 추가"
            icon="plus"
            tone="secondary"
            disabled={busy}
            onPress={() => { void editor.addCard(); }}
          />
        </View>
        <View style={{ flex: 1.3 }}>
          <Button
            title="세트 저장"
            icon="save"
            busy={busy}
            disabled={!draft.title.trim()}
            onPress={() => { void editor.save(); }}
          />
        </View>
      </View>
    </>
  );
}

/** The strip of cards, the selected card's editor, and what can be done with it. */
function CardsSection({ editor }: { editor: SetEditorState }) {
  const { colors, s } = useUI();
  const { draft, busy, selected } = editor;
  const [managing, setManaging] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const card = draft.cards[selected];
  const isLastCard = selected === draft.cards.length - 1;
  const addCard = () => { void editor.addCard(); };
  const selectCard = (index: number) => { void editor.selectCard(index); };
  return (
    <>
      <View style={[s.row, { justifyContent: "space-between" }]}>
        <Text style={s.h2}>
          나의 카드{" "}
          <Text style={{ color: colors.primary }}>{draft.cards.length}</Text>
        </Text>
      </View>
      <CardOutline cards={draft.cards} selected={selected} disabled={busy} onSelect={selectCard} onAdd={addCard} />
      {card && (
        <View style={[s.box, { padding: 12, gap: 10 }]}>
          <View style={[s.row, { justifyContent: "space-between" }]}>
            <View style={s.row}>
              <View
                style={{
                  width: 6,
                  height: 6,
                  backgroundColor: colors.primary,
                  borderRadius: 3,
                }}
              />
              <Text style={s.label}>
                CARD {String(selected + 1).padStart(2, "0")}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="카드 순서 및 관리"
              onPress={() => setManaging(true)}
              disabled={busy}
              style={{
                minHeight: 44,
                minWidth: 44,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="more" color={colors.icon} />
            </Pressable>
          </View>
          <CardComposer
            ref={editor.composer}
            key={card.id}
            card={card}
            onChange={editor.updateSelectedCard}
          />
        </View>
      )}
      <View style={[s.row, { flexWrap: "nowrap" }]}>
        <View style={{ flex: 1 }}>
          <Button
            title="이전 카드"
            icon="back"
            tone="secondary"
            disabled={busy || selected === 0}
            onPress={() => selectCard(selected - 1)}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            title="다음 카드"
            icon={isLastCard ? "plus" : "arrow"}
            iconPosition="end"
            tone="secondary"
            disabled={busy}
            onPress={() => isLastCard ? addCard() : selectCard(selected + 1)}
          />
        </View>
      </View>
      {managing && (
        <CardActionsSheet
          number={selected + 1}
          cardCount={draft.cards.length}
          busy={busy}
          onOrder={() => {
            // Selecting the same card takes the editor's text into the draft before the cards are listed.
            void editor.selectCard(selected).then((ok) => { if (ok) setOrdering(true); });
          }}
          onDuplicate={() => { void editor.duplicateCard(); }}
          onInsert={() => { void editor.insertCard(); }}
          onDelete={() => { void editor.deleteCard(); }}
          onClose={() => setManaging(false)}
        />
      )}
      {ordering && (
        <CardOrderSheet
          cards={editor.cardsToOrder()}
          setTitle={draft.title || "새 세트"}
          hint="세트를 저장하면 바뀐 순서가 반영돼요."
          onClose={() => setOrdering(false)}
          onSave={async (ids) => editor.reorderCards(ids)}
        />
      )}
    </>
  );
}
