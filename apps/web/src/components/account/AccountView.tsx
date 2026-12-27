import { countPending } from '../../store/syncQueue';
import { RECALL_LEVEL_LABEL, recallTally } from '@flashcards/types';
import { useMemo, useState } from 'react';
import { ArrowDownToLine, Check, RefreshCw, UserRound } from 'lucide-react';
import { useFlashcardStore } from '../../store/useFlashcardStore';
import { downloadLearningData } from '../../services/learningDataExport';
import { Progress } from '../ui/progress';
import { tallyClasses } from '../common/RecallBadge';
import { Button } from '../ui/button';
import { useTheme, type ThemePreference } from '@/lib/theme';
import { cn } from '@/lib/utils';
import { showConfirm } from '../../lib/dialog';
import { ArchivedFolders } from './ArchivedFolders';
import { FolderProgressSection } from './FolderProgressSection';
import { StudyLogSection } from './StudyLogSection';
import { useScreenNow } from '../../hooks/useScreenNow';

const syncLabels = {
  pending: '삭제 확인 대기 중',
  synced: '동기화 완료',
  syncing: '자료를 동기화하고 있어요',
  offline: '동기화 연결 대기 중',
  error: '동기화를 완료하지 못했어요',
};

const themeOptions: Array<[ThemePreference, string]> = [
  ['system', '기기 설정'],
  ['light', '라이트'],
  ['dark', '다크'],
];

/** The "나" tab from the mobile app: profile, display, progress, study log, sync and data. */
export function AccountView({ onNavigateFolder }: { onNavigateFolder: (folderId: string) => void }) {
  const user = useFlashcardStore((state) => state.user);
  const login = useFlashcardStore((state) => state.loginWithGoogle);
  const logout = useFlashcardStore((state) => state.logout);
  const sets = useFlashcardStore((state) => state.sets);
  const cards = useFlashcardStore((state) => state.cards);
  const syncStatus = useFlashcardStore((state) => state.syncStatus);
  const syncError = useFlashcardStore((state) => state.syncError);
  const lastSyncedAt = useFlashcardStore((state) => state.lastSyncedAt);
  const pendingSync = useFlashcardStore((state) => state.pendingSync);
  const sync = useFlashcardStore((state) => state.initCloudSync);
  const theme = useTheme();
  const [isPending, setIsPending] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const [exportStatus, setExportStatus] = useState<'idle' | 'started' | 'error'>('idle');
  const now = useScreenNow(true);
  const recall = useMemo(() => recallTally(cards, now), [cards, now]);
  const averagePercent = recall.average === undefined ? 0 : Math.round(recall.average);
  const pendingCount = countPending(pendingSync);

  const handleAccountAction = async () => {
    if (
      user &&
      !(await showConfirm('같은 계정으로 로그인하면 다시 볼 수 있습니다.', {
        title: '로그아웃할까요?',
        confirmText: '로그아웃',
      }))
    )
      return;
    setIsPending(true);
    setLogoutError(false);
    try {
      await (user ? logout() : login());
    } catch {
      // Login errors are displayed by Navbar.
      if (user) setLogoutError(true);
    } finally {
      setIsPending(false);
    }
  };

  const handleExport = () => {
    try {
      downloadLearningData(useFlashcardStore.getState());
      setExportStatus('started');
    } catch {
      setExportStatus('error');
    }
  };

  const statusTone =
    syncStatus === 'error' ? 'bg-destructive-soft text-destructive' : syncStatus === 'synced' ? 'bg-success-soft text-success' : 'bg-muted text-code';

  return (
    <div className="page-container">
      <div className="mx-auto flex max-w-[720px] flex-col gap-3">
        <h1 className="page-title hidden lg:block">나</h1>
        <section className="surface flex flex-col gap-3 p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border bg-muted">
              <UserRound aria-hidden="true" className="h-[22px] w-[22px]" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-h2 break-words">{user?.displayName || '나의 학습 공간'}</h2>
                {user && (
                  <span className="rounded-md border border-success-border bg-success-soft px-[7px] py-0.5 text-[11px] font-bold text-success">
                    로그인됨
                  </span>
                )}
              </div>
              <p className="break-words text-[13px] leading-5 text-muted-foreground">
                {user ? user.email || 'Google 계정으로 로그인됨' : '학습 자료는 이 브라우저에 저장돼요.'}
              </p>
            </div>
          </div>
          {!user && (
            <Button isLoading={isPending} onClick={handleAccountAction}>
              Google 계정으로 시작하기
            </Button>
          )}
        </section>

        <section aria-labelledby="display-settings" className="mt-2 flex flex-col gap-2.5">
          <h2 id="display-settings" className="text-h2">화면</h2>
          <div className="surface flex flex-wrap items-center justify-between gap-3 p-4">
            <span className="text-[15px] font-semibold">테마</span>
            <div role="group" aria-label="화면 테마" className="segmented">
              {themeOptions.map(([key, label]) => (
                <button key={key} type="button" aria-pressed={theme.preference === key} onClick={() => theme.setPreference(key)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section aria-labelledby="learning-summary" className="mt-2 flex flex-col gap-2.5">
          <h2 id="learning-summary" className="text-h2">지금까지 쌓은 배움</h2>
          <div className="surface flex flex-col gap-3 p-4">
            <dl className="flex justify-around">
              {(
                [
                  [sets.length, '학습 세트', 'text-foreground'],
                  [cards.length, '전체 카드', 'text-foreground'],
                  [recall.remembered, `${RECALL_LEVEL_LABEL.remembered} 카드`, 'text-success'],
                ] as const
              ).map(([value, label, color]) => (
                <div key={label} className="flex flex-col-reverse items-center gap-1.5">
                  <dt className="text-label">{label}</dt>
                  <dd className={cn('text-[22px] font-bold leading-7 tracking-[-0.6px] tabular-nums', color)}>
                    {value.toLocaleString('ko-KR')}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-col gap-2">
              <div className="flex justify-between text-[13px]">
                <span className="text-muted-foreground">
                  평균 기억 확률
                </span>
                <span className={cn('text-xs font-semibold', tallyClasses(recall).text)}>
                  {recall.average === undefined ? '' : `${averagePercent}%`}
                  {recall.average !== undefined && recall.newCount > 0 ? ' · ' : ''}
                  {recall.newCount > 0 ? `${RECALL_LEVEL_LABEL.new} ${recall.newCount}장` : ''}
                </span>
              </div>
              <Progress value={averagePercent} indicatorClassName={tallyClasses(recall).bar} aria-label="평균 기억 확률" />
            </div>
          </div>
        </section>

        <StudyLogSection now={now} />

        <FolderProgressSection now={now} onNavigateFolder={onNavigateFolder} />

        <ArchivedFolders />

        <section aria-labelledby="account-sync" className="mt-2 flex flex-col gap-2.5">
          <h2 id="account-sync" className="text-h2">저장 및 동기화</h2>
          <div className="surface flex flex-col gap-3 p-4">
            <div className="flex items-center gap-3">
              <span className={cn('flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[10px]', user ? statusTone : 'bg-muted text-code')}>
                {syncStatus === 'syncing' ? <RefreshCw className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
                <p role="status" className="text-[15px] font-semibold">
                  {user ? syncLabels[syncStatus] : '이 브라우저에 저장 중'}
                </p>
                <p className="text-label flex items-center gap-1.5">
                  <span
                    className={cn(
                      'h-[7px] w-[7px] rounded-full',
                      syncStatus === 'error' ? 'bg-destructive' : syncStatus === 'offline' ? 'bg-muted-foreground' : 'bg-success'
                    )}
                  />
                  {user ? `동기화 대기 중인 변경 ${pendingCount.toLocaleString('ko-KR')}건` : '로그인하면 다른 기기에서도 볼 수 있어요'}
                </p>
              </div>
            </div>
            {user && lastSyncedAt && (
              <p className="text-[13px] leading-5 text-muted-foreground">
                최근 동기화 · {new Date(lastSyncedAt).toLocaleString('ko-KR')}
              </p>
            )}
            {user && syncStatus === 'error' && (
              <p role="alert" className="text-sm leading-[22px] text-destructive">
                {syncError || '인터넷 연결을 확인한 뒤 다시 시도해 주세요.'} 원본과 대기 작업은 이 브라우저에 보관됩니다.
              </p>
            )}
            {user && (
              <Button variant="secondary" isLoading={syncStatus === 'syncing'} onClick={() => void sync()}>
                {syncStatus === 'error' ? '동기화 다시 시도' : '지금 동기화'}
              </Button>
            )}
          </div>
        </section>

        <section aria-labelledby="account-data" className="mt-2 flex flex-col gap-2.5">
          <h2 id="account-data" className="text-h2">학습 자료 내보내기</h2>
          <div className="surface flex flex-col gap-3 p-4">
            <p className="text-[13px] leading-5 text-muted-foreground">
              폴더, 세트, 카드 내용과 학습 상태를 JSON 파일로 저장해요. 이미지는 원본 링크가 포함돼요.
            </p>
            {exportStatus === 'started' && <p role="status" className="text-xs font-semibold text-success">자료 파일 다운로드를 시작했어요.</p>}
            {exportStatus === 'error' && <p role="alert" className="text-xs font-semibold text-destructive">파일을 만들지 못했어요. 다시 시도해 주세요.</p>}
            <Button variant="secondary" onClick={handleExport} leftIcon={<ArrowDownToLine aria-hidden="true" className="h-[18px] w-[18px]" />}>
              자료 내려받기
            </Button>
          </div>
        </section>

        {user && (
          <Button variant="secondary" className="mt-2" isLoading={isPending} onClick={handleAccountAction}>
            로그아웃
          </Button>
        )}
        {logoutError && (
          <p role="alert" className="text-sm text-destructive">
            로그아웃하지 못했어요. 다시 시도해 주세요.
          </p>
        )}
        <p className="py-3 text-center text-base font-bold text-primary">Flashcards</p>
      </div>
    </div>
  );
}
