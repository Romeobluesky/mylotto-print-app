import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, Loader2, RefreshCw, Trophy } from 'lucide-react';
import type { WinspotPastRound, WinspotPastRounds, WinspotReview, WinspotReviewCombo, WinspotReviewRound } from '@shared/index';
import { Button } from '@/components/ui/button';
import { ipc } from '@/ipc/client';
import { TitleIcon } from '@/components/title-icon';
import { cn } from '@/lib/utils';
import { Ball, Cell, Chip, DataTable, INDICATOR_CARD, IndicatorTitle, Panel, RowHead, Traits } from './analysis/ui';
import { CategoryReviewCard } from './CategoryReviewCard';

/**
 * 복기
 * 모든 지난 회차를 최근 것부터 보여 준다. 회차마다 주력 지표 결과가 나오고,
 * AI 가 제안한 유력수 · 최종 조합 · 실제 인쇄한 조합 기록이 있으면 함께 당첨번호와 비교한다.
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
    <div className="flex flex-wrap gap-2">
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

function CompareTable({ rows, max }: { rows: { label: string; value: number | null; tone: string }[]; max: number }) {
  return (
    <DataTable head={['구분', '비교', '평균']}>
      {rows.map((r) => (
        <tr key={r.label}>
          <RowHead>{r.label}</RowHead>
          <Cell>
            <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
              {r.value !== null && (
                <div className={cn('h-full rounded-full', r.tone)} style={{ width: `${Math.min(100, (r.value / max) * 100)}%` }} />
              )}
            </div>
          </Cell>
          <Cell className="w-px whitespace-nowrap font-semibold tabular-nums">{r.value ?? '–'}</Cell>
        </tr>
      ))}
    </DataTable>
  );
}

const RANKS = [1, 2, 3, 4, 5];

function PrizeTable({ rows }: { rows: { label: string; s: WinspotReview['summary']['picks'] }[] }) {
  return (
    <>
      <DataTable head={['구분', ...RANKS.map((k) => `${k}등`)]} className="[&_th]:px-2">
        {rows.map(({ label, s }) => (
          <tr key={label}>
            <RowHead>{label}</RowHead>
            {RANKS.map((k) => {
              const v = s?.prizes[String(k)] ?? 0;
              return (
                <Cell key={k} className="px-1 tabular-nums">
                  {v > 0 ? (
                    <Chip className={cn('font-semibold', prizeStyle(k))}>{v}</Chip>
                  ) : (
                    <span className="text-muted-foreground">{s ? 0 : '–'}</span>
                  )}
                </Cell>
              );
            })}
          </tr>
        ))}
      </DataTable>
      <ul className="mt-3 space-y-0.5 text-xs text-muted-foreground">
        {rows.map(({ label, s }) => (
          <li key={label}>
            {label} · {s ? `${s.combos}조합 · 평균 ${s.avgMatch}개 적중 (기대 ${s.expectedMatch})` : '기록 없음'}
          </li>
        ))}
      </ul>
    </>
  );
}

function TrendChart({ rounds }: { rounds: WinspotReviewRound[] }) {
  const pts = rounds
    .filter((r) => r.drawn && r.ai && !r.ai.practice && r.ai.hitCount !== null)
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

/** summary 를 주면 제목을 눌러 펼치는 구역이 된다 */
function Section({
  icon,
  title,
  right,
  summary,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  right?: React.ReactNode;
  summary?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const heading = (
    <span className="flex items-center gap-1.5 text-sm font-semibold">
      {icon}
      {title}
    </span>
  );
  if (summary !== undefined) {
    return (
      <div className="border-t">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center gap-3 px-5 py-3.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          {heading}
          <span className="ml-auto text-[13px] text-muted-foreground">{summary}</span>
          <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
        </button>
        {open && <div className="space-y-4 px-5 pb-4">{children}</div>}
      </div>
    );
  }
  return (
    <div className="space-y-2.5 border-t px-5 py-4">
      <div className="flex items-center gap-2">
        {heading}
        <div className="ml-auto flex items-center gap-1.5">{right}</div>
      </div>
      {children}
    </div>
  );
}

function ComboRows({ combos, drawn }: { combos: WinspotReviewCombo[]; drawn: WinspotReviewRound['drawn'] }) {
  return (
    <DataTable head={['순번', '번호', '결과']}>
      {combos.map((c, i) => (
        <tr key={i}>
          <RowHead className="text-center tabular-nums">{i + 1}</RowHead>
          <Cell left>
            <Balls numbers={c.numbers} drawn={drawn} size="sm" />
          </Cell>
          <Cell className="w-px whitespace-nowrap">
            <ResultBadge c={c} />
          </Cell>
        </tr>
      ))}
    </DataTable>
  );
}

/** 조합 묶음 한 줄 요약: 추첨 뒤에는 가장 많이 맞은 개수와 당첨 건수 */
function comboSummary(combos: WinspotReviewCombo[]): string {
  const matches = combos.flatMap((c) => (c.match === null ? [] : [c.match]));
  if (matches.length === 0) return '추첨 전';
  const won = combos.filter((c) => c.rank).length;
  return `최고 ${Math.max(...matches)}개 적중${won ? ` · 당첨 ${won}건` : ''}`;
}

/** 추첨이 끝난 뒤에 남긴 기록 표시 */
function PracticeChip() {
  return <Chip title="추첨이 끝난 뒤에 남긴 기록이라 평균과 당첨 수에 넣지 않습니다">연습 · 평균 제외</Chip>;
}

/** 저장된 기록: AI 유력수 · 최종 조합 · 실제 인쇄 */
function RecordSections({ r }: { r: WinspotReviewRound }) {
  const picked = r.picks.flatMap((p) => p.combos);
  const printed = r.prints.flatMap((p) => p.combos);
  // 한 줄 요약에는 추첨 전 기록만 쓰고, 연습용만 있으면 그렇다고 알린다
  const summaryOf = (rows: { practice?: boolean; combos: WinspotReviewCombo[] }[]) => {
    const real = rows.filter((p) => !p.practice);
    return real.length > 0 ? comboSummary(real.flatMap((p) => p.combos)) : '연습 · 평균 제외';
  };
  // 번호 분석에서는 보너스 번호를 쓰지 않는다 (2등을 가리는 조합 비교에만 쓴다)
  const main = r.drawn && { ...r.drawn, bonus: null };
  return (
    <>
      {r.ai && (
        <Section
          icon={<TitleIcon name="ai" className="mr-0" />}
          title={`AI 유력수 ${r.ai.numbers.length}개`}
          right={
            r.ai.hitCount !== null ? (
              <>
                <span className="text-[13px]">
                  적중 <b className="text-base tabular-nums">{r.ai.hitCount}</b>
                  <span className="text-muted-foreground"> / 기대 {r.ai.expected}</span>
                </span>
                {r.ai.practice ? (
                  <Chip title="추첨이 끝난 뒤에 받은 제안이라 평균과 흐름에 넣지 않습니다">연습 · 평균 제외</Chip>
                ) : (
                  <DiffBadge hits={r.ai.hitCount} expected={r.ai.expected} />
                )}
              </>
            ) : (
              <span className="text-xs text-muted-foreground">무작위 기대 {r.ai.expected}개</span>
            )
          }
        >
          {r.ai.label && <p className="truncate text-xs text-muted-foreground">요청 · {r.ai.label}</p>}
          <DataTable head={['구분', '번호', '적중']}>
            {[
              { label: 'AI 제안', numbers: r.ai.numbers, hitCount: r.ai.hitCount },
              ...(r.ai.base ? [{ label: '바꾸기 전 순위 상위', ...r.ai.base }] : []),
            ].map((x) => (
              <tr key={x.label}>
                <RowHead>{x.label}</RowHead>
                <Cell left>
                  <Balls numbers={x.numbers} drawn={main} size="sm" />
                </Cell>
                <Cell className="w-px whitespace-nowrap tabular-nums">{x.hitCount !== null ? `${x.hitCount}개` : '추첨 전'}</Cell>
              </tr>
            ))}
          </DataTable>
          {r.ai.proposalCount > 1 && (
            <p className="text-xs text-muted-foreground">이 회차 제안 {r.ai.proposalCount}번 중 마지막 제안 기준</p>
          )}
        </Section>
      )}

      {picked.length > 0 && (
        <Section
          icon={<TitleIcon name="pick" className="mr-0" />}
          title={`최종 조합 ${picked.length}개`}
          summary={summaryOf(r.picks)}
        >
          {r.picks.map((p) => (
            <div key={p.id} className="space-y-2">
              <div className="flex items-baseline gap-3 text-xs text-muted-foreground">
                {p.label && <span className="min-w-0 truncate">출처 · {p.label}</span>}
                {p.practice && <PracticeChip />}
                {p.poolHitCount !== null && (
                  <span className="ml-auto shrink-0">
                    번호 풀 {p.pool.length}개 중 {p.poolHitCount}개 적중 (기대 {Math.round(((p.pool.length * 6) / 45) * 100) / 100})
                  </span>
                )}
              </div>
              <ComboRows combos={p.combos} drawn={r.drawn} />
            </div>
          ))}
        </Section>
      )}

      {printed.length > 0 && (
        <Section
          icon={<TitleIcon name="print" className="mr-0" />}
          title={`실제 인쇄 ${printed.length}개`}
          summary={summaryOf(r.prints)}
        >
          {r.prints.map((p) => (
            <div key={p.id} className="space-y-2">
              {p.practice && <PracticeChip />}
              <ComboRows combos={p.combos} drawn={r.drawn} />
            </div>
          ))}
        </Section>
      )}
    </>
  );
}

/** 주력 지표가 그 회차 당첨번호를 얼마나 맞혔는지 */
function IndicatorResults({ data }: { data: NonNullable<WinspotPastRound['indicators']> }) {
  const groups = [
    { key: 'hotcool' as const, rows: data.signals.filter((s) => s.id.startsWith('hotcool.')) },
    { key: 'special' as const, rows: data.signals.filter((s) => s.id.startsWith('special.')) },
  ];
  const count = (key: 'oddEvenHit' | 'lowHighHit') => data.oddeven.filter((p) => p[key]).length;
  return (
    <div className="grid grid-cols-3 gap-3 px-5 pb-5">
      {groups.map((g) => (
        <section key={g.key} className={cn('space-y-3.5', INDICATOR_CARD)}>
          <IndicatorTitle indicator={g.key} />
          {g.rows.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">이 회차는 저장된 데이터가 없습니다.</p>
          ) : (
            <DataTable head={['구분', '적중 번호', '적중', '기대']} className="[&_td]:px-2 [&_th]:px-2">
              {g.rows.map((s) => (
                <tr key={s.id} title={`${s.label} ${s.numbers.length}개: ${s.numbers.join(', ')}`}>
                  <RowHead className={cn(s.label === 'HOT' && 'text-rose-300', s.label === 'COOL' && 'text-sky-300')}>{s.label}</RowHead>
                  <Cell left>
                    <div className="flex min-h-6 flex-wrap items-center gap-1.5">
                      {s.hits.length > 0 ? (
                        s.hits.map((n) => <Ball key={n} n={n} size="sm" />)
                      ) : (
                        <span className="text-xs text-muted-foreground">없음</span>
                      )}
                    </div>
                  </Cell>
                  <Cell className="w-px whitespace-nowrap tabular-nums text-muted-foreground">
                    <b className="font-semibold text-foreground">{s.hits.length}</b>/{s.numbers.length}
                  </Cell>
                  <Cell className="w-px whitespace-nowrap tabular-nums text-muted-foreground">{s.expected}</Cell>
                </tr>
              ))}
            </DataTable>
          )}
        </section>
      ))}
      <section className={cn('space-y-3.5', INDICATOR_CARD)}>
        <IndicatorTitle
          indicator="oddeven"
          right={
            <span className="whitespace-nowrap tabular-nums">
              홀짝 <b className="font-semibold text-foreground">{count('oddEvenHit')}</b>/6 · 저고{' '}
              <b className="font-semibold text-foreground">{count('lowHighHit')}</b>/6
            </span>
          }
        />
        <DataTable head={['자리', ...data.oddeven.map((p) => p.position)]} className="[&_td]:px-1 [&_th]:px-2">
          {(
            [
              ['홀짝', 'oddEven', 'oddEvenHit'],
              ['저고', 'lowHigh', 'lowHighHit'],
            ] as const
          ).map(([label, value, hit]) => (
            <tr key={label}>
              <RowHead>{label}</RowHead>
              {data.oddeven.map((p) => (
                <Cell key={p.position} title={`${p.position}자리 예측 ${p[value]} ${p[hit] ? '적중' : '빗나감'}`}>
                  <span className={cn('inline-flex align-middle', !p[hit] && 'opacity-30 grayscale')}>
                    <Traits value={p[value]} />
                  </span>
                </Cell>
              ))}
            </tr>
          ))}
        </DataTable>
      </section>
    </div>
  );
}

/** 추첨이 끝난 회차 */
function RoundCard({ round, record }: { round: WinspotPastRound; record?: WinspotReviewRound }) {
  // 보너스는 조합의 2등을 가릴 때만 필요하다
  const bonus = record && record.picks.length + record.prints.length > 0 ? record.drawn?.bonus : null;
  return (
    <article className="overflow-hidden rounded-xl border bg-card">
      <header className="flex flex-wrap items-center gap-5 px-5 py-4">
        <div className="min-w-[76px]">
          <h2 className="text-lg font-semibold leading-none">
            <TitleIcon name="round" />
            {round.inning}회
          </h2>
          <div className="mt-1 text-xs text-muted-foreground">{round.date}</div>
        </div>
        <div className="flex items-center gap-1.5">
          {round.numbers.map((n) => (
            <Ball key={n} n={n} size="lg" />
          ))}
          {bonus && (
            <>
              <span className="px-0.5 text-muted-foreground">+</span>
              <Ball n={bonus} size="lg" />
            </>
          )}
        </div>
      </header>
      {round.indicators && <IndicatorResults data={round.indicators} />}
      {record && <RecordSections r={record} />}
    </article>
  );
}

/** 추첨 전 회차: 한 줄로 접어 둔다 */
function PendingCard({ r }: { r: WinspotReviewRound }) {
  const [open, setOpen] = useState(false);
  const parts = [
    r.ai && `AI 유력수 ${r.ai.numbers.length}개`,
    r.picks.length > 0 && `최종 조합 ${r.picks.flatMap((p) => p.combos).length}개`,
    r.prints.length > 0 && `실제 인쇄 ${r.prints.flatMap((p) => p.combos).length}개`,
  ].filter(Boolean);
  return (
    <article className="overflow-hidden rounded-xl border bg-card">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 px-5 py-3.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <h2 className="text-[15px] font-semibold">
          <TitleIcon name="round" />
          {r.inning}회
        </h2>
        <Chip tone="accent">추첨 전</Chip>
        <span className="text-[13px] text-muted-foreground">{parts.join(' · ')}</span>
        <ChevronDown className={cn('ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && <RecordSections r={r} />}
    </article>
  );
}

/* ── 화면 ── */

export function ReviewView() {
  const [data, setData] = useState<WinspotReview | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [past, setPast] = useState<WinspotPastRound[]>([]);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const [pastError, setPastError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);

  /** before 가 없으면 처음부터 다시, 있으면 그 앞 회차를 이어 붙인다 */
  const loadPast = useCallback(async (before: number | null) => {
    setLoadingMore(true);
    setPastError('');
    const r = await ipc.winspotGet<WinspotPastRounds>(`/api/app/review/rounds?limit=10${before ? `&before=${before}` : ''}`);
    setLoadingMore(false);
    if (!r.ok) {
      setPastError(r.error);
      return;
    }
    setPast((prev) => (before ? [...prev.filter((x) => x.inning >= before), ...r.data.rounds] : r.data.rounds));
    setNextBefore(r.data.nextBefore);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const [r] = await Promise.all([ipc.winspotGet<WinspotReview>('/api/app/review?limit=100'), loadPast(null)]);
    setLoading(false);
    if (r.ok) setData(r.data);
    else setError(r.error);
  }, [loadPast]);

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
  const recordOf = new Map(data.rounds.map((r) => [r.inning, r]));
  const ai = summary.ai;
  const barMax = Math.max(3, ai?.avgHits ?? 0, ai?.avgBaseHits ?? 0, ai?.avgExpected ?? 0) * 1.15;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div className="flex items-center gap-2">
        <span className="text-[13px] text-muted-foreground">성적에 넣은 지난 회차 {summary.drawnInnings}개</span>
        <Button size="sm" variant="ghost" className="ml-auto h-8 gap-1.5 text-[13px]" onClick={() => void load()} disabled={loading || loadingMore}>
          <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
          새로고침
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <Panel icon="average" title="AI 유력수 평균 적중">
          {ai ? (
            <>
              <CompareTable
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

        <Panel icon="draw" title="조합 당첨">
          <PrizeTable
            rows={[
              { label: '최종 조합', s: summary.picks },
              { label: '실제 인쇄', s: summary.prints },
            ]}
          />
        </Panel>

        <Panel icon="flow" title="회차별 AI 적중 흐름">
          <TrendChart rounds={data.rounds} />
        </Panel>
      </div>

      {summary.drawnInnings > 0 && summary.drawnInnings < 10 && (
        <p className="rounded-lg bg-amber-400/10 px-4 py-3 text-[13px] text-amber-200">
          아직 {summary.drawnInnings}회차뿐이라 기대값과의 차이는 우연과 구분할 수 없습니다. 최소 10회차 이상 쌓인 뒤에 판단하세요.
        </p>
      )}

      <CategoryReviewCard />

      <div className="space-y-3">
        {data.rounds
          .filter((r) => !r.drawn)
          .map((r) => (
            <PendingCard key={r.inning} r={r} />
          ))}
        {past.map((r) => (
          <RoundCard key={r.inning} round={r} record={recordOf.get(r.inning)} />
        ))}
        {pastError && (
          <div className="flex items-center gap-3 rounded-xl border px-5 py-4 text-[13px]">
            <span className="text-destructive">지난 회차를 불러오지 못했습니다: {pastError}</span>
            <Button size="sm" variant="outline" className="h-8" onClick={() => void loadPast(past.length > 0 ? nextBefore : null)}>
              다시 시도
            </Button>
          </div>
        )}
        {!pastError && (nextBefore !== null || loadingMore) && (
          <Button variant="outline" className="h-10 w-full gap-2" onClick={() => void loadPast(nextBefore)} disabled={loadingMore}>
            {loadingMore && <Loader2 className="h-4 w-4 animate-spin" />}
            {loadingMore ? '지난 회차를 불러오는 중…' : '이전 10회차 더 보기'}
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Ball n={7} size="sm" state="hit" sample /> 적중
        </span>
        <span className="flex items-center gap-1.5">
          <Ball n={7} size="sm" state="bonus" sample /> 보너스 적중 (2등 판정용)
        </span>
        <span className="flex items-center gap-1.5">
          <Ball n={7} size="sm" state="miss" sample /> 빗나감
        </span>
        <span>무작위 기대 = 같은 개수를 아무렇게나 골랐을 때의 평균 적중 개수</span>
        <span>HOT · COOL = 고정수 중심 6개 중 3개 이상에서 잡힌 번호</span>
        <span>홀짝추세의 흐린 칸 = 예측이 빗나간 자리</span>
      </div>
    </div>
  );
}
