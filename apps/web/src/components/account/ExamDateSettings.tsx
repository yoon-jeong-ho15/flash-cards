import React, { useState } from 'react';
import { examDateError, localDay } from '@flashcards/types';
import { useExamPlan } from '../../hooks/useExamPlan';
import { showAlert } from '../../lib/dialog';
import { Input } from '../common/Input';
import { Button } from '../ui/button';

/** The account page's exam date. Give it a key per account, so a typed date never moves to another one. */
export const ExamDateSettings: React.FC = () => {
  const { plan, update } = useExamPlan();
  const [date, setDate] = useState(plan.examDate ?? '');
  const [error, setError] = useState<string | null>(null);
  const today = localDay(Date.now());

  const save = (examDate: string | undefined) => {
    if (!update({ examDate })) {
      void showAlert('브라우저 저장 공간을 확인해 주세요.', { title: '저장하지 못했어요' });
      return;
    }
    setDate(examDate ?? '');
    setError(null);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const problem = examDateError(date, today);
    if (problem) setError(problem);
    else save(date);
  };

  return (
    <section aria-labelledby="exam-date" className="mt-2 flex flex-col gap-2.5">
      <h2 id="exam-date" className="text-h2">시험일</h2>
      {/* noValidate: the form explains a wrong date itself. */}
      <form noValidate onSubmit={submit} className="surface flex flex-col gap-3 p-4">
        <p id="exam-date-help" className="text-[13px] leading-5 text-muted-foreground">
          내일 목록부터 적용돼요. 이 기기에만 저장돼요.
        </p>
        <Input
          type="date"
          aria-labelledby="exam-date"
          aria-describedby={error ? 'exam-date-error' : 'exam-date-help'}
          aria-invalid={!!error}
          min={today}
          value={date}
          onChange={(event) => {
            setDate(event.target.value);
            setError(null);
          }}
        />
        {error && <p id="exam-date-error" role="alert" className="text-xs font-semibold text-destructive">{error}</p>}
        <div className="flex gap-2">
          <Button type="submit" className="flex-1" disabled={!!plan.examDate && plan.examDate === date}>저장</Button>
          {plan.examDate && (
            <Button variant="secondary" className="flex-1" onClick={() => save(undefined)}>지우기</Button>
          )}
        </div>
      </form>
    </section>
  );
};
