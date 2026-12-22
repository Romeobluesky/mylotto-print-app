import { useCallback, useEffect, useState } from 'react';
import { History, Loader2, Printer, RefreshCw, Sparkles, Target, Trophy } from 'lucide-react';
import type { WinspotReview, WinspotReviewCombo, WinspotReviewRound } from '@shared/index';
import { Button } from '@/components/ui/button';
import { ipc } from '@/ipc/client';
import { cn } from '@/lib/utils';
import { Ball, Chip, Panel } from './analysis/ui';
import { CategoryReviewCard } from './CategoryReviewCard';

/**
 * 복기
 * AI 가 제안한 유력수, 직접 고른 최종 조합, 실제 인쇄한 조합을 당첨번호와 비교한다.
 * 적중 개수는 항상 무작위 기대값과 나란히 보여준다.
 */

function Balls({
  numbers,
  drawn,
  size = 'md',
}: {
  numbers: number[];
  drawn: WinspotReviewRound['drawn'];
  size?: 'sm' | 'md';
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

/** 1~3등은 금색, 4~5등은 강조색 */
const prizeStyle = (rank: number) => (rank <= 3 ? 'bg-[#f2c14e] text-[#3d2c00]' : 'bg-primary text-primary-foreground');

function ResultBadge({ c }: { c: WinspotReviewCombo }) {
  if (c.match === null) return <Chip>추첨 전</Chip>;
  if (c.rank)
    return (
      <Chip className={cn('font-semibold', prizeStyle(c.rank))}>
        <Trophy className="h-3 w-3" />
        {c.rank}등
      </Chip>
    );
  return (
    <Chip>
      {c.match}개 적중{c.bonusMatch ? ' + 보너스' : ''}
    </Chip>
  );
}

function DiffBadge({ hits, expected }: { hits: number; expected: number }) {
  const diff = Math.round((hits - expected) * 100) / 100;
  return (
    <Chip tone={diff > 0 ? 'good' : diff < 0 ? 'bad' : 'neutral'}>
      기대 대비 {diff > 0 ? '+' : ''}
      {diff}
    </Chip>
  );
}

/* ── 요약 ── */

function CompareBars({ rows, max }: { rows: { label: string; value: number | null; tone: string; note?: string }[]; max: number }) {
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.label} className="grid grid-cols-[92px_1fr_36px] items-center gap-2">
          <span className="text-xs text-muted-foreground">{r.label}</span>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            {r.value !== null && (
              <div className={cn('h-full rounded-full', r.tone)} style={{ width: `${Math.min(100, (r.value / max) * 100)}%` }} />
            )}
          </div>
          <span className="text-right text-[13px] font-semibold tabular-nums">{r.value ?? '-'}</span>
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
              'flex min-w-[42px] flex-col items-center rounded-md px-1.5 py-1 text-xs leading-tight',
              v > 0 ? prizeStyle(k) : 'bg-muted/60 text-muted-foreground',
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

function TrendChart({ rounds }: { rounds: WinspotReviewRound[] }) {
  const pts = rounds
    .filter((r) => r.drawn && r.ai && r.ai.hitCount !== null)
    .map((r) => ({ inning: r.inning, hits: r.ai!.hitCount!, expected: r.ai!.expected }))
    .reverse();
  if (pts.length < 2) {
    return <p className="text-[13px] text-muted-foreground">추첨이 끝난 회차가 2개 이상 쌓이면 흐름이 그려집니다.</p>;
  }
  const max = Math.max(3, ...pts.map((p) => Math.max(p.hits, p.expected))) + 0.5;
  return (
    <>
      <div className="flex h-28 items-end gap-1.5">
        {pts.map((p) => (
          <div key={p.inning} className="flex flex-1 flex-col items-center gap-1" title={`${p.inning}회: 적중 ${p.hits} / 기대 ${p.expected}`}>
            <div className="relative flex h-20 w-full items-end justify-center">
              <div
                className="absolute inset-x-0 border-t border-dashed border-muted-foreground/50"
                style={{ bottom: `${(p.expected / max) * 100}%` }}
              />
              <div
                className={cn('w-3/5 max-w-6 rounded-t', p.hits > p.expected ? 'bg-emerald-400' : p.hits < p.expected ? 'bg-rose-400' : 'bg-muted-foreground')}
                style={{ height: `${Math.max(4, (p.hits / max) * 100)}%` }}
              />
            </div>
            <span className="text-xs tabular-nums text-muted-foreground">{p.inning}</span>
          </div>
        ))}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">막대 = 적중 개수 · 점선 = 무작위 기대</p>
    </>
  );
}

/* ── 회차 카드 ── */

function Section({ icon, title, right, children }: { icon: React.ReactNode; title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-2.5 border-t px-5 py-4">
      <div className="flex items-center gap-2">
        <span className="flex items-center gap-1.5 text-sm font-semibold">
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
          <span className="w-4 text-right text-xs tabular-nums text-muted-foreground">{i + 1}</span>
          <Balls numbers={c.numbers} drawn={drawn} size="sm" />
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
      <header className="flex flex-wrap items-center gap-4 px-5 py-4">
        <div>
          <div className="text-lg font-semibold leading-none">{r.inning}회</div>
          <div className="mt-1 text-xs text-muted-foreground">{r.drawn?.date ?? '추첨 전'}</div>
        </div>
        {r.drawn ? (
          <div className="flex items-center gap-1.5">
            {r.drawn.numbers.map((n) => (
              <Ball key={n} n={n} size="lg" />
            ))}
            {r.drawn.bonus && (
              <>
                <span className="px-0.5 text-muted-foreground">+</span>
                <Ball n={r.drawn.bonus} size="lg" />
              </>
            )}
          </div>
        ) : (
          <Chip tone="accent">추첨 결과를 기다리는 중</Chip>
        )}
      </header>

      {r.ai && (
        <Section
          icon={<Sparkles className="h-3.5 w-3.5 text-muted-foreground" />}
          title={`AI 유력수 ${r.ai.numbers.length}개`}
          right={
            r.ai.hitCount !== null ? (
              <>
                <span className="text-[13px]">
                  적중 <b className="text-base tabular-nums">{r.ai.hitCount}</b>
                  <span className="text-muted-foreground"> / 기대 {r.ai.expected}</span>
                </span>
                <DiffBadge hits={r.ai.hitCount} expected={r.ai.expected} />
              </>
            ) : (
              <span className="text-xs text-muted-foreground">무작위 기대 {r.ai.expected}개</span>
            )
          }
        >
          {r.ai.label && <p className="truncate text-xs text-muted-foreground">요청 · {r.ai.label}</p>}
          <Balls numbers={r.ai.numbers} drawn={r.drawn} />
          {r.ai.base && (
            <div className="flex items-center gap-2 pt-1">
              <span className="shrink-0 text-xs text-muted-foreground">
                바꾸기 전 순위 상위{r.ai.base.hitCount !== null ? ` · 적중 ${r.ai.base.hitCount}` : ''}
              </span>
              <Balls numbers={r.ai.base.numbers} drawn={r.drawn} size="sm" />
            </div>
          )}
          {r.ai.proposalCount > 1 && (
            <p className="text-xs text-muted-foreground">이 회차 제안 {r.ai.proposalCount}번 중 마지막 제안 기준</p>
          )}
        </Section>
      )}

      {r.picks.map((p) => (
        <Section
          key={p.id}
          icon={<Target className="h-3.5 w-3.5 text-muted-foreground" />}
          title={`최종 조합 ${p.combos.length}개`}
          right={
            p.poolHitCount !== null ? (
              <span className="text-xs text-muted-foreground">
                번호 풀 {p.pool.length}개 중 {p.poolHitCount}개 적중 (기대 {Math.round(((p.pool.length * 6) / 45) * 100) / 100})
              </span>
            ) : undefined
          }
        >
          {p.label && <p className="truncate text-xs text-muted-foreground">출처 · {p.label}</p>}
          <ComboRows combos={p.combos} drawn={r.drawn} />
        </Section>
      ))}

      {printed.length > 0 && (
        <Section
          icon={<Printer className="h-3.5 w-3.5 text-muted-foreground" />}
          title={`실제 인쇄 ${printed.length}개`}
          right={<span className="text-xs text-muted-foreground">파일·수동·AI 조합 모두</span>}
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
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex items-center gap-2">
        <span className="text-[13px] text-muted-foreground">추첨이 끝난 회차 {summary.drawnInnings}개</span>
        <Button size="sm" variant="ghost" className="ml-auto h-8 gap-1.5 text-[13px]" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
          새로고침
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <Panel title="AI 유력수 평균 적중">
          {ai ? (
            <>
              <CompareBars
                max={barMax}
                rows={[
                  { label: 'AI 제안', value: ai.avgHits, tone: 'bg-primary' },
                  { label: '바꾸기 전 순위', value: ai.avgBaseHits, tone: 'bg-muted-foreground' },
                  { label: '무작위 기대', value: ai.avgExpected, tone: 'bg-muted-foreground/50' },
                ]}
              />
              <p className="mt-3 text-xs text-muted-foreground">
                {ai.innings}회차 · 평균 {ai.avgSize}개 제안 · 회차마다 마지막 제안 기준
              </p>
            </>
          ) : (
            <p className="text-[13px] text-muted-foreground">추첨이 끝난 AI 제안이 아직 없습니다.</p>
          )}
        </Panel>

        <Panel title="조합 당첨">
          <div className="space-y-3">
            {[
              { label: '최종 조합', s: summary.picks },
              { label: '실제 인쇄', s: summary.prints },
            ].map(({ label, s }) => (
              <div key={label} className="space-y-1.5">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-semibold">{label}</span>
                  <span className="text-muted-foreground">
                    {s ? `${s.combos}조합 · 평균 ${s.avgMatch}개 (기대 ${s.expectedMatch})` : '기록 없음'}
                  </span>
                </div>
                <PrizePills prizes={s?.prizes ?? {}} />
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="회차별 AI 적중 흐름">
          <TrendChart rounds={data.rounds} />
        </Panel>
      </div>

      {summary.drawnInnings > 0 && summary.drawnInnings < 10 && (
        <p className="rounded-lg bg-amber-400/10 px-4 py-3 text-[13px] text-amber-200">
          아직 {summary.drawnInnings}회차뿐이라 기대값과의 차이는 우연과 구분할 수 없습니다. 최소 10회차 이상 쌓인 뒤에 판단하세요.
        </p>
      )}

      <CategoryReviewCard />

      {data.rounds.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed py-14 text-center">
          <History className="h-8 w-8 text-muted-foreground/40" />
          <p className="text-sm font-medium">아직 복기 기록이 없습니다</p>
          <p className="text-[13px] text-muted-foreground">
            AI 비서에서 유력수를 받거나, 조합을 인쇄 목록에 넣거나 인쇄하면 회차별로 쌓입니다.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {data.rounds.map((r) => (
            <RoundCard key={r.inning} r={r} />
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Ball n={7} size="sm" state="hit" /> 적중
        </span>
        <span className="flex items-center gap-1.5">
          <Ball n={7} size="sm" state="bonus" /> 보너스 적중
        </span>
        <span className="flex items-center gap-1.5">
          <Ball n={7} size="sm" state="miss" /> 빗나감
        </span>
        <span>무작위 기대 = 같은 개수를 아무렇게나 골랐을 때의 평균 적중 개수</span>
      </div>
    </div>
  );
}
