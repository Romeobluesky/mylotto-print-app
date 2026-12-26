import { useEffect, useId, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { TitleIcon, type TitleIconName } from '@/components/title-icon';
import { cn } from '@/lib/utils';
import { FOCUS_CLASS, useNumberFocus } from './number-focus';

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

/** 클릭하면 같은 화면의 같은 번호를 모두 강조한다. 범례처럼 번호가 아닌 견본은 sample 로 쓴다 */
export function Ball({
  n,
  size = 'md',
  state = 'plain',
  sample = false,
}: {
  n: number;
  size?: 'sm' | 'md' | 'lg';
  state?: BallState;
  sample?: boolean;
}) {
  const { focused, toggle } = useNumberFocus();
  const on = !sample && focused === n;
  return (
    <span
      onClick={
        sample
          ? undefined
          : (e) => {
              // 조합 줄(label) 안에서는 체크가 함께 바뀌지 않게 한다. 버튼 안에서는 버튼도 그대로 동작한다
              e.preventDefault();
              toggle(n);
            }
      }
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold tabular-nums',
        !sample && 'cursor-pointer select-none hover:brightness-110',
        size === 'sm' && 'h-6 w-6 text-xs',
        size === 'md' && 'h-8 w-8 text-sm',
        size === 'lg' && 'h-9 w-9 text-[15px]',
        state === 'miss' ? 'bg-muted text-muted-foreground' : ballClass(n),
        state === 'hit' && 'ring-2 ring-emerald-400 ring-offset-2 ring-offset-card',
        state === 'bonus' && 'ring-2 ring-amber-300 ring-offset-2 ring-offset-card',
        on && FOCUS_CLASS,
        on && (state === 'plain' || state === 'miss') && 'ring-primary',
        on && state === 'miss' && 'text-foreground',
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

/* ── 표 (브리핑 카드 공통): 제목 줄 + 줄마다 칸 ── */

export function DataTable({ head, className, children }: { head: React.ReactNode[]; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn('overflow-hidden rounded-lg border', className)}>
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr className="bg-muted/70 text-xs text-muted-foreground">
            {head.map((h, i) => (
              <th key={i} scope="col" className={cn('whitespace-nowrap border-b px-3 py-2 font-medium', i > 0 && 'border-l')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">{children}</tbody>
      </table>
    </div>
  );
}

/** 줄 제목 칸 */
export function RowHead({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return <th scope="row" className={cn('w-px whitespace-nowrap bg-muted/30 px-3 py-2 text-left font-semibold', className)} {...props} />;
}

/** 값 칸. 번호 묶음이 아니면 가운데로 맞춘다 */
export function Cell({ left = false, className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement> & { left?: boolean }) {
  return <td className={cn('border-l px-3 py-2', left ? 'text-left' : 'text-center', className)} {...props} />;
}

/* ── 카드 ── */

export function Panel({
  icon,
  title,
  subtitle,
  right,
  children,
  className,
}: {
  icon?: TitleIconName;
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
          <h2 className="shrink-0 text-[15px] font-semibold">
            {icon && <TitleIcon name={icon} />}
            {title}
          </h2>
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
  hotcool: { title: '고정수 분석' },
  special: { title: '통계 A / B / C' },
  oddeven: { title: '홀짝추세' },
};
export type IndicatorKey = keyof typeof INDICATORS;

export const INDICATOR_CARD = 'rounded-xl border bg-background/50 p-4';

export function IndicatorTitle({ indicator, right }: { indicator: IndicatorKey; right?: React.ReactNode }) {
  const { title } = INDICATORS[indicator];
  return (
    <h3 className="flex items-center gap-2.5 text-[15px] font-semibold">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/20 text-[#bdbbff]">
        <TitleIcon name={indicator} className="mr-0 h-[18px] w-[18px] text-inherit" />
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
    <span className={cn('inline-flex gap-0.5 align-middle', vertical && 'flex-col')}>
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

/* ── 물음표 풍선도움말 ── */

/**
 * 제목 옆 물음표. 누르면 바로 아래에 설명이 뜨고, 다시 누르거나 다른 곳을 누르거나 Esc 로 닫는다.
 * 풍선은 가까운 relative 부모의 너비에 맞춰 뜨므로, 스크롤 영역에 잘리지 않는다
 */
export function HelpTip({ label, children }: { label: string; children: React.ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!button.current?.contains(t) && !bubble.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={`${label} 도움말`}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          open ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/50 text-muted-foreground hover:border-primary hover:text-foreground',
        )}
      >
        ?
      </button>
      {open && (
        <div
          ref={bubble}
          id={id}
          role="status"
          className="absolute inset-x-0 top-full z-20 mt-1.5 select-text space-y-1 rounded-lg border bg-popover px-3 py-2.5 text-xs font-normal leading-relaxed text-popover-foreground shadow-lg shadow-black/50"
        >
          {children}
        </div>
      )}
    </>
  );
}

/* ── 조합 수: 직접 입력 + 간편 버튼 ── */

export const MAX_COMBOS = 100;
const QUICK_COUNTS = [20, 30, 50, 100];

/** 1~100 사이 정수가 아니면 null */
export function parseCount(value: string): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= MAX_COMBOS ? n : null;
}

export function CountPicker({ value, onChange, className }: { value: string; onChange: (value: string) => void; className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-1', className)} role="group" aria-label="조합 수">
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        inputMode="numeric"
        aria-label="조합 수 직접 입력"
        className="h-7 w-12 px-1 text-center text-[13px]"
      />
      {QUICK_COUNTS.map((n) => (
        <ChoiceButton
          key={n}
          selected={value.trim() === String(n)}
          onClick={() => onChange(String(n))}
          aria-label={`${n}개`}
          className="h-7 px-1.5 py-0 text-xs tabular-nums"
        >
          {n}
        </ChoiceButton>
      ))}
    </div>
  );
}
