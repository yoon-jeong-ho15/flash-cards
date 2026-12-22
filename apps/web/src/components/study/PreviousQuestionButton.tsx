import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Goes back to the question before, for example to edit its card after moving on too soon. */
export const PreviousQuestionButton = ({ disabled, onClick }: { disabled: boolean; onClick: () => void }) => (
  <Button
    variant="secondary"
    disabled={disabled}
    aria-label="이전 문제"
    aria-keyshortcuts="ArrowLeft"
    title="이전 문제 (←)"
    data-previous-question
    onClick={onClick}
    className="w-12 px-0"
  >
    <ArrowLeft className="h-[18px] w-[18px]" />
  </Button>
);
