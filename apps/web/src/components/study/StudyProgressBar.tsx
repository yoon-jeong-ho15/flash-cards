import React from 'react';
import { Layers, RotateCcw } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';

interface StudyProgressBarProps {
  totalCards: number;
  position: number;
  againCount: number;
  round: number;
  className?: string;
}

export const StudyProgressBar: React.FC<StudyProgressBarProps> = ({
  totalCards,
  position,
  againCount,
  round,
  className,
}) => {
  const percentage = totalCards > 0 ? Math.round((position / totalCards) * 100) : 0;

  return (
    <Card className={cn('w-full max-w-2xl mx-auto p-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-medium mb-3">
        <Badge variant="warning" className="gap-1.5 font-medium py-1">
          <RotateCcw className="w-3.5 h-3.5" />
          <span>다시 볼 카드 <strong className="font-mono">{againCount}</strong>장</span>
        </Badge>

        <div className="flex items-center gap-2">
          {round > 1 && (
            <Badge variant="secondary" className="gap-1 font-mono text-xs">
              <Layers className="w-3 h-3 text-primary" />
              Round {round}
            </Badge>
          )}
          <span className="text-foreground font-semibold font-mono text-xs sm:text-sm">
            {percentage}%
          </span>
        </div>
      </div>

      <Progress value={percentage} className="h-2" />
    </Card>
  );
};
