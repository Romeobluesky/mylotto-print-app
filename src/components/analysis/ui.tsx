import { BarChart3, Pin, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * WinSpot 분석 창 공통 부품 (브리핑 · 심층 분석 · AI 비서 · 복기)
 *
 * - 색은 globals.css 의 `.winspot` 토큰을 쓴다. 강조색은 primary 하나만 쓴다.
 * - 글자 크기: 결론 20px / 제목 15px / 본문 14px / 보조 12~13px. 12px 보다 작게 쓰지 않는다.
 */

/* ── 로또 공 (동행복권 색 구분, 색마다 읽기 쉬운 글자색) ── */

export function ballClass(n: number): string {
  if (n <= 10) return 'bg-[#f2c14e] text-[#3d2c00]';
  if (n <= 20) return 'bg-[#5aa9e6] text-[#06263f]';
  if (n <= 30) return 'bg-[#ef7674] text-[#450d0c]';
  if (n <= 40) return 'bg-[#a9b0bb] text-[#23272e]';
  return 'bg-[#6cc495] text-[#06301b]';
}

/** 같은 색을 흐리게: 배경만 투명하게 하고 숫자는 읽히게 둔다 */
export function ballFadedClass(n: number): string {
  const text = 'text-foreground/65';
  if (n <= 10) return `bg-[#f2c14e]/25 ${text}`;
  if (n <= 20) return `bg-[#5aa9e6]/25 ${text}`;
  if (n <= 30) return `bg-[#ef7674]/25 ${text}`;
  if (n <= 40) return `bg-[#a9b0bb]/25 ${text}`;
  return `bg-[#6cc495]/25 ${text}`;
}

export type BallState = 'plain' | 'hit' | 'miss' | 'bonus';

export function Ball({ n, size = 'md', state = 'plain' }: { n: number; size?: 'sm' | 'md' | 'lg'; state?: BallState }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold tabular-nums',
        size === 'sm' && 'h-6 w-6 text-xs',
        size === 'md' && 'h-8 w-8 text-sm',
        size === 'lg' && 'h-9 w-9 text-[15px]',
        state === 'miss' ? 'bg-muted text-muted-foreground' : ballClass(n),
        state === 'hit' && 'ring-2 ring-emerald-400 ring-offset-2 ring-offset-card',
        state === 'bonus' && 'ring-2 ring-amber-300 ring-offset-2 ring-offset-card',
      )}
      title={state === 'hit' ? `${n} 적중` : state === 'bonus' ? `${n} 보너스 적중` : undefined}
    >
      {n}
    </span>
  );
}

export function BallRow({ nums, empty = '없음' }: { nums: number[]; empty?: string }) {
  if (nums.length === 0) return <span className="text-[13px] text-muted-foreground">{empty}</span>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {nums.map((n) => (
        <Ball key={n} n={n} size="sm" />
      ))}
    </div>
  );
}

/* ── 카드 ── */

export function Panel({
  title,
  subtitle,
  right,
  children,
  className,
}: {
  title?: string;
  subtitle?: string;
  right?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('rounded-xl border bg-card p-5', className)}>
      {title && (
        <header className="mb-3.5 flex items-baseline gap-2">
          <h2 className="shrink-0 text-[15px] font-semibold">{title}</h2>
          {subtitle && <span className="text-[13px] text-muted-foreground">{subtitle}</span>}
          {right && <div className="ml-auto shrink-0">{right}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

/* ── 주력 지표 카드 (브리핑 · 복기에서 같은 모양) ── */

const INDICATORS = {
  hotcool: { title: '고정수 분석', icon: Pin },
  special: { title: '통계 A / B / C', icon: BarChart3 },
  oddeven: { title: '홀짝추세', icon: TrendingUp },
};
export type IndicatorKey = keyof typeof INDICATORS;

export const INDICATOR_CARD = 'rounded-xl border bg-background/50 p-4';

export function IndicatorTitle({ indicator, right }: { indicator: IndicatorKey; right?: React.ReactNode }) {
  const { title, icon: Icon } = INDICATORS[indicator];
  return (
    <h3 className="flex items-center gap-2.5 text-[15px] font-semibold">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/20 text-[#bdbbff]">
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <span className="whitespace-nowrap">{title}</span>
      {right && <span className="ml-auto text-[13px] font-normal text-muted-foreground">{right}</span>}
    </h3>
  );
}

/* ── 배지 ── */

const TONES = {
  neutral: 'bg-muted text-muted-foreground',
  accent: 'bg-primary/20 text-[#bdbbff]',
  good: 'bg-emerald-400/15 text-emerald-300',
  warn: 'bg-amber-400/15 text-amber-200',
  bad: 'bg-rose-400/15 text-rose-300',
};

export function Chip({ tone = 'neutral', className, ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: keyof typeof TONES }) {
  return (
    <span
      className={cn('inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-xs tabular-nums', TONES[tone], className)}
      {...props}
    />
  );
}

/* ── 홀짝·저고 표시: 홀·저 = 파랑, 짝·고 = 빨강 ── */

/** '홀', '저', '홀저' 처럼 붙은 글자를 한 글자씩 색 칸으로 보여 준다 */
export function Traits({ value, vertical = false }: { value: string; vertical?: boolean }) {
  return (
    <span className={cn('inline-flex gap-0.5', vertical && 'flex-col')}>
      {[...value].map((ch, i) => (
        <span
          key={i}
          className={cn(
            'flex h-5 w-5 items-center justify-center rounded text-xs font-semibold text-white',
            ch === '홀' || ch === '저' ? 'bg-blue-600' : 'bg-red-600',
          )}
        >
          {ch}
        </span>
      ))}
    </span>
  );
}

/* ── 고르는 버튼 (필터 · 옵션) ── */

export function ChoiceButton({
  selected,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { selected: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        'rounded-md border px-2.5 py-1 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
        selected ? 'border-primary bg-primary/20 text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
        className,
      )}
      {...props}
    />
  );
}
