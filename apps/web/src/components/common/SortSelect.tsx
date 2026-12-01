import { ChevronDown } from 'lucide-react';
import type { SetSortOption } from '../../types';
import { cn } from '@/lib/utils';

export const sortOptions: Array<[SetSortOption, string]> = [
  ['date-desc', '최근 수정순'],
  ['date-asc', '오래된 순'],
  ['name-asc', '이름 오름차순'],
  ['name-desc', '이름 내림차순'],
];

/** The mobile Select look: a subtle filled control with a chevron. */
export function SortSelect({
  label,
  value,
  onChange,
  className,
}: {
  label: string;
  value: SetSortOption;
  onChange: (value: SetSortOption) => void;
  className?: string;
}) {
  return (
    <div className={cn('relative', className)}>
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value as SetSortOption)}
        className="field cursor-pointer appearance-none py-0 pr-10 text-[13px]"
      >
        {sortOptions.map(([key, title]) => (
          <option key={key} value={key}>
            {title}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-icon" />
    </div>
  );
}
