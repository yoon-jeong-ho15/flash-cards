/** The mobile result ring: remembered cards over the round, drawn in the success color. */
export function ResultRing({
  percent,
  label,
  caption = '기억',
  stroke = 'rgb(var(--success))',
}: {
  percent: number;
  label: string;
  caption?: string;
  stroke?: string;
}) {
  const r = 54;
  const circumference = 2 * Math.PI * r;
  return (
    <div role="img" aria-label={`${caption === '기억' ? '기억한 카드' : caption} ${label}, ${percent}%`} className="relative flex h-[132px] w-[132px] flex-col items-center justify-center">
      <svg width="132" height="132" viewBox="0 0 132 132" className="absolute inset-0" aria-hidden="true">
        <circle cx="66" cy="66" r={r} fill="none" stroke="rgb(var(--track))" strokeWidth="12" />
        {percent > 0 && (
          <circle
            cx="66"
            cy="66"
            r={r}
            fill="none"
            stroke={stroke}
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={`${(circumference * percent) / 100} ${circumference}`}
            transform="rotate(-90 66 66)"
          />
        )}
      </svg>
      <span className="text-[28px] font-bold leading-9 tracking-[-0.6px] tabular-nums">{label}</span>
      <span className="text-caption">{caption}</span>
    </div>
  );
}
