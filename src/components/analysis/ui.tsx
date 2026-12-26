import { useEffect, useId, useRef, useState } from 'react';
import type { WinspotComboCondition, WinspotGenerateRequest } from '@shared/index';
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

/* ── 점수 조건 ── */

/** winspot.kr 당첨번호리스트의 점수로 조합을 거르는 범위. 두 조합 만들기 화면이 함께 쓴다 */
export interface PointFilter {
  on: boolean;
  min: string;
  max: string;
}

const POINT_KEY = 'winspot.combo.point';
const POINT_PRESETS = [
  { label: '60~85', min: '60', max: '85' },
  { label: '60↑', min: '60', max: '100' },
];
const DEFAULT_POINT: PointFilter = { on: true, min: '60', max: '85' };

export function usePointFilter(): [PointFilter, (next: PointFilter) => void] {
  const [filter, setFilter] = useState<PointFilter>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(POINT_KEY) ?? 'null') as PointFilter | null;
      return v && typeof v.on === 'boolean' && parsePoint(v) ? { on: v.on, min: String(v.min), max: String(v.max) } : DEFAULT_POINT;
    } catch {
      return DEFAULT_POINT;
    }
  });
  const change = (next: PointFilter) => {
    setFilter(next);
    // 입력하다 만 값은 기억하지 않는다
    if (parsePoint(next)) localStorage.setItem(POINT_KEY, JSON.stringify(next));
  };
  return [filter, change];
}

function parsePoint({ min, max }: PointFilter): { pointMin: number; pointMax: number } | null {
  const [a, b] = [min, max].map((v) => (/^\d{1,3}$/.test(String(v).trim()) ? Number(v) : NaN));
  return a >= 0 && b <= 100 && a <= b ? { pointMin: a, pointMax: b } : null;
}

/** 서버에 보낼 점수 범위. 쓰지 않으면 빈 객체, 입력이 잘못됐으면 null */
export function pointParams(filter: PointFilter): { pointMin?: number; pointMax?: number } | null {
  return filter.on ? parsePoint(filter) : {};
}

export const POINT_INPUT_ERROR = '점수는 0~100 사이로, 최소가 최대보다 크지 않게 입력해 주세요.';
/** 점수를 모르는 예전 서버는 조건을 무시하고 조합을 돌려준다 */
export const POINT_SERVER_ERROR = 'WinSpot 서버가 아직 점수 조건을 지원하지 않아 조합을 만들지 않았습니다. 서버를 업데이트하거나 점수를 끄고 만들어 주세요.';
export const pointIgnored = (filter: PointFilter, combos: { point?: number }[]) => filter.on && combos.some((c) => c.point === undefined);

export function PointPicker({ value, onChange, className }: { value: PointFilter; onChange: (next: PointFilter) => void; className?: string }) {
  const input = (key: 'min' | 'max', label: string) => (
    <Input
      value={value[key]}
      onChange={(e) => onChange({ ...value, on: true, [key]: e.target.value })}
      inputMode="numeric"
      aria-label={label}
      className={cn('h-7 w-9 px-1 text-center text-[13px]', !value.on && 'opacity-50')}
    />
  );
  return (
    <div className={cn('flex items-center gap-1 whitespace-nowrap', className)} role="group" aria-label="점수 조건">
      <ChoiceButton selected={!value.on} onClick={() => onChange({ ...value, on: false })} className="h-7 px-1.5 py-0 text-xs">
        안 씀
      </ChoiceButton>
      {POINT_PRESETS.map((p) => (
        <ChoiceButton
          key={p.label}
          selected={value.on && value.min.trim() === p.min && value.max.trim() === p.max}
          onClick={() => onChange({ on: true, min: p.min, max: p.max })}
          className="h-7 px-1.5 py-0 text-xs tabular-nums"
        >
          {p.label}
        </ChoiceButton>
      ))}
      {input('min', '점수 최소')}
      <span className="text-xs text-muted-foreground">~</span>
      {input('max', '점수 최대')}
    </div>
  );
}

/* ── 연속번호 조건 ── */

const RUN_KEY = 'winspot.combo.maxPairs';
/** 이어진 번호 쌍의 최대 개수. 1·2·3 은 2쌍, 1·2·3·4·5 는 4쌍이다. null 이면 쓰지 않는다 */
const RUN_CHOICES: { max: number | null; label: string }[] = [
  { max: null, label: '안 씀' },
  { max: 0, label: '없음' },
  { max: 1, label: '1쌍 이하' },
  { max: 2, label: '2쌍 이하' },
];
const DEFAULT_RUN = 2;

export function useMaxPairs(): [number | null, (next: number | null) => void] {
  const [max, setMax] = useState<number | null>(() => {
    const v = localStorage.getItem(RUN_KEY);
    const found = RUN_CHOICES.find((c) => String(c.max) === v);
    return found ? found.max : DEFAULT_RUN;
  });
  const change = (next: number | null) => {
    setMax(next);
    localStorage.setItem(RUN_KEY, String(next));
  };
  return [max, change];
}

/** 연속번호 조건을 더한다. 연번 조건이 이미 있으면(심층 분석) 더 엄격한 쪽으로 합치고, 서로 맞지 않으면 null */
export function withMaxPairs(conditions: WinspotComboCondition[], max: number | null): WinspotComboCondition[] | null {
  if (max === null) return conditions;
  const existing = conditions.find((c) => c.kind === 'consecutive');
  if (!existing) return [...conditions, { kind: 'consecutive', min: 0, max }];
  if (existing.min > max) return null;
  return conditions.map((c) => (c === existing ? { ...c, max: Math.min(c.max, max) } : c));
}

export function MaxPairsPicker({ value, onChange }: { value: number | null; onChange: (next: number | null) => void }) {
  return (
    <div className="flex items-center gap-1 whitespace-nowrap" role="group" aria-label="연속번호 조건">
      {RUN_CHOICES.map((c) => (
        <ChoiceButton key={c.label} selected={value === c.max} onClick={() => onChange(c.max)} className="h-7 px-1.5 py-0 text-xs">
          {c.label}
        </ChoiceButton>
      ))}
    </div>
  );
}

/* ── 번호대별 개수 ── */

/** winspot.kr 과 같은 번호대 구분. 색은 공 색과 같다 */
const ZONES = [
  { name: '단번대', short: '단', from: 1, to: 10 },
  { name: '십번대', short: '십', from: 11, to: 20 },
  { name: '이십번대', short: '이십', from: 21, to: 30 },
  { name: '삼십번대', short: '삼십', from: 31, to: 40 },
  { name: '사십번대', short: '사십', from: 41, to: 45 },
];
const ZONE_KEY = 'winspot.combo.zoneMax';
const ZONE_LIMITS = [0, 1, 2, 3, 4];

/** 번호대마다 최대 개수. 1 이상이면 그 번호대가 1개는 꼭 들어가고, 0 이면 넣지 않는다. null 이면 제한 없음 */
export type ZoneMax = (number | null)[];

export function useZoneMax(): [ZoneMax, (next: ZoneMax) => void] {
  const [zones, setZones] = useState<ZoneMax>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(ZONE_KEY) ?? 'null') as unknown;
      if (Array.isArray(v) && v.length === ZONES.length && v.every((x) => x === null || ZONE_LIMITS.includes(x))) return v as ZoneMax;
    } catch {
      /* 저장된 값이 깨졌으면 제한 없음으로 시작한다 */
    }
    return ZONES.map(() => null);
  });
  const change = (next: ZoneMax) => {
    setZones(next);
    localStorage.setItem(ZONE_KEY, JSON.stringify(next));
  };
  return [zones, change];
}

/** 서버에 보낼 값. 모두 제한 없음이면 보내지 않는다 */
export const zoneParams = (zones: ZoneMax): Pick<WinspotGenerateRequest, 'zoneRanges'> =>
  zones.some((v) => v !== null) ? { zoneRanges: zones.map((max) => (max === null ? null : { min: Math.min(1, max), max })) } : {};

const zoneCount = (numbers: number[], i: number) => numbers.filter((n) => n >= ZONES[i].from && n <= ZONES[i].to).length;

/** 번호 풀로는 번호대 조건을 맞출 수 없으면 안내 문구 */
export function zoneInputError(zones: ZoneMax, pool: number[]): string | null {
  const missing = ZONES.filter((_, i) => zones[i] && zoneCount(pool, i) === 0).map((z) => z.name);
  if (missing.length > 0) return `고른 번호에 ${missing.join('·')} 번호가 없습니다. 번호를 더 고르거나 그 번호대를 제한 없음으로 바꿔 주세요.`;
  const sum = zones.reduce<number>((acc, v, i) => acc + Math.min(v ?? 6, zoneCount(pool, i)), 0);
  return sum < 6 ? `이 번호대 조건으로는 한 조합에 ${sum}개까지만 들어가 6개를 채울 수 없습니다. 개수를 늘려 주세요.` : null;
}

export const ZONE_SERVER_ERROR = 'WinSpot 서버가 아직 번호대 조건을 지원하지 않아 조합을 만들지 않았습니다. 서버를 업데이트하거나 번호대 제한을 모두 풀고 만들어 주세요.';
/** 예전 서버는 번호대 조건을 무시하므로, 조건을 벗어난 조합이 왔는지 본다 */
export const zoneIgnored = (zones: ZoneMax, combos: { numbers: number[] }[]) =>
  combos.some((c) =>
    zones.some((max, i) => {
      const n = zoneCount(c.numbers, i);
      return max !== null && (n > max || n < Math.min(1, max));
    }),
  );

export function ZonePicker({ value, onChange, short = false }: { value: ZoneMax; onChange: (next: ZoneMax) => void; short?: boolean }) {
  return (
    <div className={cn('flex', short ? 'gap-0.5' : 'gap-2')} role="group" aria-label="번호대별 개수">
      {ZONES.map((z, i) => (
        <label key={z.name} className={cn('flex flex-col gap-1', short ? 'min-w-0 flex-1' : 'w-[84px]')} title={`${z.name} (${z.from}~${z.to})`}>
          <span className={cn('rounded px-1 text-center text-[11px] font-semibold leading-4', ballClass(z.from))}>{short ? z.short : z.name}</span>
          <select
            value={value[i] ?? ''}
            onChange={(e) => onChange(value.map((v, k) => (k === i ? (e.target.value === '' ? null : Number(e.target.value)) : v)))}
            aria-label={`${z.name} 개수`}
            className={cn(
              'h-7 w-full rounded-md border bg-background text-xs tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              short ? 'px-0 tracking-tighter' : 'px-0.5',
              value[i] === null ? 'border-input text-muted-foreground' : 'border-primary font-semibold',
            )}
          >
            <option value="">{short ? '-' : '제한 없음'}</option>
            {ZONE_LIMITS.map((n) => (
              <option key={n} value={n}>
                {n > 1 ? `1~${n}` : n}
              </option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}
