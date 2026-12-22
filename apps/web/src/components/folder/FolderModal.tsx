import React, { useState, useRef } from 'react';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { Folder } from 'lucide-react';
import { DAILY_AMOUNT_ERROR, DEFAULT_DAILY_NEW, DEFAULT_DAILY_REVIEW, MAX_DAILY_AMOUNT, parseDailyAmount } from '@flashcards/types';
import { Modal } from '../common/Modal';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';

interface FolderModalProps {
  folderId?: string; // 없으면 신규 생성
  onClose: () => void;
  onSaved?: (folderId: string) => void;
}

export const FolderModal: React.FC<FolderModalProps> = ({
  folderId,
  onClose,
  onSaved,
}) => {
  const folders = useFlashcardStore(state => state.folders);
  const addFolder = useFlashcardStore(state => state.addFolder);
  const updateFolder = useFlashcardStore(state => state.updateFolder);
  const initial = folders.find(folder => folder.id === folderId);
  const [title, setTitle] = useState(initial?.title || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [dailyNew, setDailyNew] = useState(String(initial?.dailyNew ?? DEFAULT_DAILY_NEW));
  const [dailyReview, setDailyReview] = useState(String(initial?.dailyReview ?? DEFAULT_DAILY_REVIEW));
  const [error, setError] = useState<string | null>(null);
  const [amountError, setAmountError] = useState(false);
  const saving = useRef(false);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('폴더 제목을 입력해 주세요.');
      return;
    }

    const amounts = { dailyNew: parseDailyAmount(dailyNew), dailyReview: parseDailyAmount(dailyReview) };
    if (amounts.dailyNew === null || amounts.dailyReview === null) {
      setAmountError(true);
      return;
    }
    const settings = { dailyNew: amounts.dailyNew, dailyReview: amounts.dailyReview };

    if (saving.current) return;
    saving.current = true;
    setIsSaving(true);
    try {
      let savedId: string;
      if (folderId) {
        await updateFolder(folderId, { title: trimmedTitle, description: description.trim(), ...settings });
        savedId = folderId;
      } else {
        savedId = await addFolder(trimmedTitle, description.trim(), settings);
      }

      if (onSaved) onSaved(savedId);
      onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : '저장하지 못했습니다.');
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  };

  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      title={folderId ? '폴더 수정' : '새 폴더 생성'}
      icon={<Folder className="w-5 h-5 text-primary" />}
      maxWidth="md"
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        <div>
          <Label htmlFor="folder-title" required>폴더 이름</Label>
          <Input
            id="folder-title"
            required
            aria-invalid={Boolean(error)}
            aria-describedby={error ? 'folder-title-error' : undefined}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError(null);
            }}
            placeholder='예: "수능 영어", "한국사 필수 개념", "통합과학"'
            autoFocus
            error={error || undefined}
          />
          {error && <p id="folder-title-error" role="alert" className="mt-1 text-xs text-destructive font-medium">{error}</p>}
        </div>

        <div>
          <Label htmlFor="folder-description">설명 (선택)</Label>
          <Input
            id="folder-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="폴더에 대한 간단한 설명"
          />
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">오늘의 학습</legend>
          <div className="grid grid-cols-2 gap-3">
            {([
              ['folder-daily-new', '하루 새 카드', dailyNew, setDailyNew],
              ['folder-daily-review', '하루 복습', dailyReview, setDailyReview],
            ] as const).map(([id, label, value, setValue]) => (
              <div key={id}>
                <Label htmlFor={id}>{label}</Label>
                <Input
                  id={id}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={MAX_DAILY_AMOUNT}
                  step={1}
                  required
                  value={value}
                  aria-invalid={amountError && parseDailyAmount(value) === null}
                  aria-describedby={amountError ? 'folder-amount-error' : 'folder-amount-help'}
                  onChange={(e) => {
                    setValue(e.target.value);
                    setAmountError(false);
                  }}
                />
              </div>
            ))}
          </div>
          {amountError ? (
            <p id="folder-amount-error" role="alert" className="text-xs font-medium text-destructive">{DAILY_AMOUNT_ERROR}</p>
          ) : (
            <p id="folder-amount-help" className="break-keep text-xs leading-5 text-muted-foreground">
              0장이면 오늘 페이지에 나오지 않아요. 오늘 이미 시작했다면 내일부터 바뀌어요.
            </p>
          )}
        </fieldset>

        <div className="flex items-center justify-end gap-2 pt-4 border-t border-border">
          <Button variant="outline" size="sm" onClick={onClose}>
            취소
          </Button>
          <Button type="submit" disabled={isSaving} variant="default" size="sm">
            {folderId ? '수정 완료' : '폴더 만들기'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
