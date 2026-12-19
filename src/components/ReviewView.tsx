import { useCallback, useEffect, useState } from 'react';
import { History, Loader2, Printer, RefreshCw, Sparkles, Target, TrendingUp, Trophy } from 'lucide-react';
import type { WinspotReview, WinspotReviewCombo, WinspotReviewRound } from '@shared/index';
import { Button } from '@/components/ui/button';
import { ipc } from '@/ipc/client';
import { cn } from '@/lib/utils';

/**
 * 복기
 * AI 가 제안한 유력수, 직접 고른 최종 조합, 실제 인쇄한 조합을 당첨번호와 비교한다.
 * 적중 개수는 항상 무작위 기대값과 나란히 보여준다.
 */

/* ── 로또 공 ── */

function ballColor(n: number): string {
  if (n <= 10) return 'bg-amber-400 text-white';
  if (n <= 20) return 'bg-sky-500 text-white';
  if (n <= 30) return 'bg-rose-500 text-white';
  if (n <= 40) return 'bg-slate-500 text-white';
  return 'bg-emerald-500 text-white';
}

type BallState = 'plain' | 'hit' | 'miss' | 'bonus';

function Ball({ n, state = 'plain', size = 'sm' }: { n: number; state?: BallState; size?: 'xs' | 'sm' | 'md' }) {
  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-full font-bold tabular-nums',
        size === 'md' && 'h-9 w-9 text-sm',
        size === 'sm' && 'h-7 w-7 text-xs',
        size === 'xs' && 'h-5 w-5 text-[10px]',
        state === 'miss' ? 'bg-muted text-muted-foreground/70' : ballColor(n),
        state === 'hit' && 'ring-2 ring-emerald-500 ring-offset-2 ring-offset-background',
        state === 'bonus' && 'ring-2 ring-amber-400 ring-offset-2 ring-offset-background',
      )}
      title={state === 'hit' ? `${n} 적중` : state === 'bonus' ? `${n} 보너스 적중` : undefined}
    >
      {n}
    </span>
  );
}

function Balls({
  numbers,
  drawn,
  size = 'sm',
}: {
  numbers: number[];
  drawn: WinspotReviewRound['drawn'];
  size?: 'xs' | 'sm' | 'md';
}) {
  const win = new Set(drawn?.numbers ?? []);
  return (
    <div className="flex flex-wrap gap-1.5">
      {numbers.map((n) => (
        <Ball
          key={n}
          n={n}
          size={size}
          state={!drawn ? 'plain' : win.has(n) ? 'hit' : drawn.bonus === n ? 'bonus' : 'miss'}
        />
      ))}
    </div>
  );
}

/* ── 배지 ── */

const PRIZE_STYLE: Record<number, string> = {
  1: 'bg-amber-500 text-white',
  2: 'bg-orange-500 text-white',
  3: 'bg-rose-500 text-white',
  4: 'bg-indigo-500 text-white',
  5: 'bg-sky-500 text-white',
};

function ResultBadge({ c }: { c: WinspotReviewCombo }) {
  if (c.match === null) return <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">추첨 전</span>;
  if (c.rank)
    return (
      <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold', PRIZE_STYLE[c.rank])}>
        <Trophy className="h-3 w-3" />
        {c.rank}등
      </span>
    );
  return (
    <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] tabular-nums text-muted-foreground">
      {c.match}개 적중{c.bonusMatch ? ' + 보너스' : ''}
    </span>
  );
}

function DiffBadge({ hits, expected }: { hits: number; expected: number }) {
  const diff = Math.round((hits - expected) * 100) / 100;
  return (
    <span
      className={cn(
        'rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums',
        diff > 0 && 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
        diff < 0 && 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
        diff === 0 && 'bg-muted text-muted-foreground',
      )}
    >
      기대 대비 {diff > 0 ? '+' : ''}
      {diff}
    </span>
  );
}

/* ── 요약 ── */

function CompareBars({ rows, max }: { rows: { label: string; value: number | null; tone: string; note?: string }[]; max: number }) {
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.label} className="grid grid-cols-[96px_1fr_44px] items-center gap-2">
          <span className="text-[11px] text-muted-foreground">{r.label}</span>
          <div className="h-3 overflow-hidden rounded-full bg-muted">
            {r.value !== null && (
              <div className={cn('h-full rounded-full', r.tone)} style={{ width: `${Math.min(100, (r.value / max) * 100)}%` }} />
            )}
          </div>
          <span className="text-right text-xs font-bold tabular-nums">{r.value ?? '-'}</span>
        </div>
      ))}
    </div>
  );
}

function PrizePills({ prizes }: { prizes: Record<string, number> }) {
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((k) => {
        const v = prizes[String(k)] ?? 0;
        return (
          <span
            key={k}
            className={cn(
              'flex min-w-[42px] flex-col items-center rounded-md px-1.5 py-1 text-[10px] leading-tight',
              v > 0 ? PRIZE_STYLE[k] : 'bg-muted text-muted-foreground/60',
            )}
          >
            <span>{k}등</span>
            <b className="text-sm tabular-nums">{v}</b>
          </span>
        );
      })}
    </div>
  );
}

function SummaryCard({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-4">
      <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

function TrendChart({ rounds }: { rounds: WinspotReviewRound[] }) {
  const pts = rounds
    .filter((r) => r.drawn && r.ai && r.ai.hitCount !== null)
    .map((r) => ({ inning: r.inning, hits: r.ai!.hitCount!, expected: r.ai!.expected }))
    .reverse();
  if (pts.length < 2) {
    return <p className="py-6 text-center text-[11px] text-muted-foreground">추첨이 끝난 회차가 2개 이상 쌓이면 흐름이 그려집니다.</p>;
  }
  const max = Math.max(3, ...pts.map((p) => Math.max(p.hits, p.expected))) + 0.5;
  return (
    <div className="flex h-28 items-end gap-1.5">
      {pts.map((p) => (
        <div key={p.inning} className="flex flex-1 flex-col items-center gap-1" title={`${p.inning}회: 적중 ${p.hits} / 기대 ${p.expected}`}>
          <div className="relative flex h-20 w-full items-end justify-center">
            <div
              className="absolute inset-x-0 border-t border-dashed border-muted-foreground/50"
              style={{ bottom: `${(p.expected / max) * 100}%` }}
            />
            <div
              className={cn('w-3/5 max-w-6 rounded-t', p.hits > p.expected ? 'bg-emerald-500' : p.hits < p.expected ? 'bg-rose-400' : 'bg-slate-400')}
              style={{ height: `${Math.max(4, (p.hits / max) * 100)}%` }}
            />
          </div>
          <span className="text-[9px] tabular-nums text-muted-foreground">{p.inning}</span>
        </div>
      ))}
    </div>
  );
}

/* ── 회차 카드 ── */

function Section({ icon, title, right, children }: { icon: React.ReactNode; title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-2 border-t px-4 py-3">
      <div className="flex items-center gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold">
          {icon}
          {title}
        </span>
        <div className="ml-auto flex items-center gap-1.5">{right}</div>
      </div>
      {children}
    </div>
  );
}

function ComboRows({ combos, drawn }: { combos: WinspotReviewCombo[]; drawn: WinspotReviewRound['drawn'] }) {
  return (
    <div className="space-y-1.5">
      {combos.map((c, i) => (
        <div key={i} className="flex items-center gap-3 rounded-lg bg-muted/30 px-2.5 py-1.5">
          <span className="w-4 text-right text-[10px] tabular-nums text-muted-foreground">{i + 1}</span>
          <Balls numbers={c.numbers} drawn={drawn} size="xs" />
          <span className="ml-auto">
            <ResultBadge c={c} />
          </span>
        </div>
      ))}
    </div>
  );
}

function RoundCard({ r }: { r: WinspotReviewRound }) {
  const printed = r.prints.flatMap((p) => p.combos);
  return (
    <article className="overflow-hidden rounded-xl border bg-card">
      <header className="flex flex-wrap items-center gap-3 bg-muted/40 px-4 py-3">
        <div>
          <div className="text-lg font-extrabold leading-none">{r.inning}회</div>
          <div className="mt-1 text-[10px] text-muted-foreground">{r.drawn?.date ?? '추첨 전'}</div>
        </div>
        {r.drawn ? (
          <div className="flex items-center gap-1.5">
            {r.drawn.numbers.map((n) => (
              <Ball key={n} n={n} size="md" />
            ))}
            {r.drawn.bonus && (
              <>
                <span className="px-0.5 text-muted-foreground">+</span>
                <Ball n={r.drawn.bonus} size="md" />
              </>
            )}
          </div>
        ) : (
          <span className="rounded-full bg-indigo-100 px-2.5 py-1 text-[11px] font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
            추첨 결과를 기다리는 중
          </span>
        )}
      </header>

      {r.ai && (
        <Section
          icon={<Sparkles className="h-3.5 w-3.5 text-indigo-500" />}
          title={`AI 유력수 ${r.ai.numbers.length}개`}
          right={
            r.ai.hitCount !== null ? (
              <>
                <span className="text-xs">
                  적중 <b className="text-base tabular-nums">{r.ai.hitCount}</b>
                  <span className="text-muted-foreground"> / 기대 {r.ai.expected}</span>
                </span>
                <DiffBadge hits={r.ai.hitCount} expected={r.ai.expected} />
              </>
            ) : (
              <span className="text-[10px] text-muted-foreground">무작위 기대 {r.ai.expected}개</span>
            )
          }
        >
          {r.ai.label && <p className="truncate text-[11px] text-muted-foreground">요청 · {r.ai.label}</p>}
          <Balls numbers={r.ai.numbers} drawn={r.drawn} />
          {r.ai.base && (
            <div className="flex items-center gap-2 pt-1">
              <span className="shrink-0 text-[10px] text-muted-foreground">
                바꾸기 전 순위 상위{r.ai.base.hitCount !== null ? ` · 적중 ${r.ai.base.hitCount}` : ''}
              </span>
              <Balls numbers={r.ai.base.numbers} drawn={r.drawn} size="xs" />
            </div>
          )}
          {r.ai.proposalCount > 1 && (
            <p className="text-[10px] text-muted-foreground">이 회차 제안 {r.ai.proposalCount}번 중 마지막 제안 기준</p>
          )}
        </Section>
      )}

      {r.picks.map((p) => (
        <Section
          key={p.id}
          icon={<Target className="h-3.5 w-3.5 text-rose-500" />}
          title={`최종 조합 ${p.combos.length}개`}
          right={
            p.poolHitCount !== null ? (
              <span className="text-[10px] text-muted-foreground">
                번호 풀 {p.pool.length}개 중 {p.poolHitCount}개 적중 (기대 {Math.round(((p.pool.length * 6) / 45) * 100) / 100})
              </span>
            ) : undefined
          }
        >
          {p.label && <p className="truncate text-[11px] text-muted-foreground">출처 · {p.label}</p>}
          <ComboRows combos={p.combos} drawn={r.drawn} />
        </Section>
      ))}

      {printed.length > 0 && (
        <Section
          icon={<Printer className="h-3.5 w-3.5 text-slate-500" />}
          title={`실제 인쇄 ${printed.length}개`}
          right={<span className="text-[10px] text-muted-foreground">파일·수동·AI 조합 모두</span>}
        >
          <ComboRows combos={printed} drawn={r.drawn} />
        </Section>
      )}
    </article>
  );
}

/* ── 화면 ── */

export function ReviewView() {
  const [data, setData] = useState<WinspotReview | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const r = await ipc.winspotGet<WinspotReview>('/api/app/review?limit=30');
    setLoading(false);
    if (r.ok) setData(r.data);
    else setError(r.error);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!data) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
        {error ? <span className="text-destructive">{error}</span> : <Loader2 className="h-4 w-4 animate-spin" />}
        {error && (
          <Button size="sm" variant="outline" className="h-7" onClick={() => void load()}>
            다시 시도
          </Button>
        )}
      </div>
    );
  }

  const { summary } = data;
  const ai = summary.ai;
  const barMax = Math.max(3, ai?.avgHits ?? 0, ai?.avgBaseHits ?? 0, ai?.avgExpected ?? 0) * 1.15;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex items-center gap-2">
        <History className="h-4 w-4 text-indigo-500" />
        <h2 className="text-base font-bold">복기</h2>
        <span className="text-xs text-muted-foreground">추첨이 끝난 회차 {summary.drawnInnings}개</span>
        <Button size="sm" variant="outline" className="ml-auto h-7 gap-1" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
          새로고침
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <SummaryCard icon={<Sparkles className="h-3.5 w-3.5 text-indigo-500" />} title="AI 유력수 평균 적중">
          {ai ? (
            <>
              <CompareBars
                max={barMax}
                rows={[
                  { label: 'AI 제안', value: ai.avgHits, tone: 'bg-indigo-500' },
                  { label: '바꾸기 전 순위', value: ai.avgBaseHits, tone: 'bg-slate-400' },
                  { label: '무작위 기대', value: ai.avgExpected, tone: 'bg-muted-foreground/30' },
                ]}
              />
              <p className="mt-3 text-[10px] text-muted-foreground">
                {ai.innings}회차 · 평균 {ai.avgSize}개 제안 · 회차마다 마지막 제안 기준
              </p>
            </>
          ) : (
            <p className="py-4 text-center text-[11px] text-muted-foreground">추첨이 끝난 AI 제안이 아직 없습니다.</p>
          )}
        </SummaryCard>

        <SummaryCard icon={<Trophy className="h-3.5 w-3.5 text-amber-500" />} title="조합 당첨">
          <div className="space-y-3">
            {[
              { label: '최종 조합', s: summary.picks },
              { label: '실제 인쇄', s: summary.prints },
            ].map(({ label, s }) => (
              <div key={label} className="space-y-1.5">
                <div className="flex items-baseline justify-between text-[11px]">
                  <span className="font-semibold">{label}</span>
                  <span className="text-muted-foreground">
                    {s ? `${s.combos}조합 · 평균 ${s.avgMatch}개 (기대 ${s.expectedMatch})` : '기록 없음'}
                  </span>
                </div>
                <PrizePills prizes={s?.prizes ?? {}} />
              </div>
            ))}
          </div>
        </SummaryCard>

        <SummaryCard icon={<TrendingUp className="h-3.5 w-3.5 text-emerald-500" />} title="회차별 AI 적중 흐름">
          <TrendChart rounds={data.rounds} />
          <p className="mt-1 text-[10px] text-muted-foreground">막대 = 적중 개수 · 점선 = 무작위 기대</p>
        </SummaryCard>
      </div>

      {summary.drawnInnings > 0 && summary.drawnInnings < 10 && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          아직 {summary.drawnInnings}회차뿐이라 기대값과의 차이는 우연과 구분할 수 없습니다. 최소 10회차 이상 쌓인 뒤에 판단하세요.
        </p>
      )}

      {data.rounds.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed py-14 text-center">
          <History className="h-8 w-8 text-muted-foreground/40" />
          <p className="text-sm font-medium">아직 복기 기록이 없습니다</p>
          <p className="text-xs text-muted-foreground">
            AI 분석 비서에서 유력수를 받거나, 조합을 인쇄 목록에 넣거나 인쇄하면 회차별로 쌓입니다.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {data.rounds.map((r) => (
            <RoundCard key={r.inning} r={r} />
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4 text-[10px] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Ball n={7} size="xs" state="hit" /> 적중
        </span>
        <span className="flex items-center gap-1.5">
          <Ball n={7} size="xs" state="bonus" /> 보너스 적중
        </span>
        <span className="flex items-center gap-1.5">
          <Ball n={7} size="xs" state="miss" /> 빗나감
        </span>
        <span>무작위 기대 = 같은 개수를 아무렇게나 골랐을 때의 평균 적중 개수</span>
      </div>
    </div>
  );
}
