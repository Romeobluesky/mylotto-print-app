import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import type { WinspotReview, WinspotReviewRound } from '@shared/index';
import { Button } from '@/components/ui/button';
import { ipc } from '@/ipc/client';
import { cn } from '@/lib/utils';

/**
 * 복기 (3단계)
 * AI 가 제안한 유력수와 직접 고른 최종 조합을 실제 당첨번호와 비교한다.
 * 적중 개수는 항상 무작위 기대값과 나란히 보여준다.
 */

function NumberChips({ numbers, hits, bonus }: { numbers: number[]; hits?: number[] | null; bonus?: number | null }) {
  const hitSet = new Set(hits ?? []);
  return (
    <div className="flex flex-wrap gap-0.5">
      {numbers.map((n) => (
        <span
          key={n}
          className={cn(
            'flex h-5 min-w-5 items-center justify-center rounded px-0.5 text-[10px] font-semibold tabular-nums',
            hitSet.has(n)
              ? 'bg-emerald-500 text-white'
              : bonus === n
                ? 'bg-amber-400 text-white'
                : 'bg-muted text-muted-foreground',
          )}
        >
          {n}
        </span>
      ))}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border bg-background px-3 py-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="text-lg font-bold tabular-nums">{value}</div>
      {sub && <div className="text-[10px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

function compare(hits: number | null, expected: number) {
  if (hits === null) return null;
  const diff = Math.round((hits - expected) * 100) / 100;
  return (
    <span className={cn('text-[10px]', diff > 0 ? 'text-emerald-600' : diff < 0 ? 'text-rose-600' : 'text-muted-foreground')}>
      ({diff > 0 ? '+' : ''}
      {diff})
    </span>
  );
}

function RoundCard({ r }: { r: WinspotReviewRound }) {
  return (
    <div className="rounded-lg border bg-background p-3">
      <div className="mb-2 flex items-center gap-2">
        <h3 className="text-sm font-bold">{r.inning}회</h3>
        {r.drawn ? (
          <>
            <NumberChips numbers={r.drawn.numbers} hits={r.drawn.numbers} />
            {r.drawn.bonus && <span className="text-[10px] text-muted-foreground">+ 보너스 {r.drawn.bonus}</span>}
            {r.drawn.date && <span className="ml-auto text-[10px] text-muted-foreground">{r.drawn.date}</span>}
          </>
        ) : (
          <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] text-indigo-700">추첨 전</span>
        )}
      </div>

      {r.ai && (
        <div className="space-y-1 border-t pt-2">
          <div className="flex items-baseline gap-2 text-xs">
            <b>AI 유력수 {r.ai.numbers.length}개</b>
            {r.ai.hitCount !== null && (
              <span>
                적중 <b>{r.ai.hitCount}</b> · 무작위 기대 {r.ai.expected} {compare(r.ai.hitCount, r.ai.expected)}
              </span>
            )}
            {r.ai.proposalCount > 1 && (
              <span className="text-[10px] text-muted-foreground">이 회차 제안 {r.ai.proposalCount}번 중 마지막</span>
            )}
          </div>
          {r.ai.label && <div className="truncate text-[10px] text-muted-foreground">요청: {r.ai.label}</div>}
          <NumberChips numbers={r.ai.numbers} hits={r.ai.hits} bonus={r.drawn?.bonus} />
          {r.ai.base && (
            <div className="flex items-center gap-2 pt-1 text-[11px] text-muted-foreground">
              <span className="shrink-0">
                바꾸기 전 순위 상위{r.ai.base.hitCount !== null ? ` · 적중 ${r.ai.base.hitCount}` : ''}
              </span>
              <NumberChips numbers={r.ai.base.numbers} hits={r.ai.base.hits} bonus={r.drawn?.bonus} />
            </div>
          )}
        </div>
      )}

      {r.picks.map((p) => (
        <div key={p.id} className="mt-2 space-y-1 border-t pt-2">
          <div className="flex items-baseline gap-2 text-xs">
            <b>최종 조합 {p.combos.length}개</b>
            {p.poolHitCount !== null && (
              <span className="text-muted-foreground">
                번호 풀 {p.pool.length}개 중 적중 {p.poolHitCount} (기대 {Math.round(((p.pool.length * 6) / 45) * 100) / 100})
              </span>
            )}
          </div>
          {p.label && <div className="truncate text-[10px] text-muted-foreground">출처: {p.label}</div>}
          <div className="space-y-0.5">
            {p.combos.map((c, i) => (
              <div key={i} className="flex items-center gap-2">
                <NumberChips numbers={c.numbers} hits={r.drawn ? c.numbers.filter((n) => r.drawn!.numbers.includes(n)) : null} bonus={r.drawn?.bonus} />
                {c.match !== null && (
                  <span className={cn('text-[10px] tabular-nums', c.rank ? 'font-bold text-emerald-600' : 'text-muted-foreground')}>
                    {c.match}개{c.bonusMatch ? '+보너스' : ''}
                    {c.rank ? ` · ${c.rank}등` : ''}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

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
  const prizeText = summary.picks
    ? Object.entries(summary.picks.prizes)
        .filter(([, v]) => v > 0)
        .map(([k, v]) => `${k}등 ${v}`)
        .join(' · ') || '당첨 없음'
    : '';

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-bold">복기</h2>
        <span className="text-xs text-muted-foreground">
          추첨이 끝난 회차 {summary.drawnInnings}개 기준 · 회차마다 AI 의 마지막 제안 1건으로 계산
        </span>
        <Button size="sm" variant="outline" className="ml-auto h-7 gap-1" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
          새로고침
        </Button>
      </div>

      <div className="grid grid-cols-4 gap-3">
        <Stat
          label="AI 유력수 평균 적중"
          value={summary.ai?.avgHits != null ? String(summary.ai.avgHits) : '-'}
          sub={summary.ai ? `무작위 기대 ${summary.ai.avgExpected} · ${summary.ai.innings}회차` : '추첨 끝난 기록 없음'}
        />
        <Stat
          label="바꾸기 전 순위 상위"
          value={summary.ai?.avgBaseHits != null ? String(summary.ai.avgBaseHits) : '-'}
          sub="AI 가 손대지 않았다면"
        />
        <Stat
          label="최종 조합 평균 적중"
          value={summary.picks?.avgMatch != null ? String(summary.picks.avgMatch) : '-'}
          sub={summary.picks ? `무작위 기대 ${summary.picks.expectedMatch} · ${summary.picks.combos}조합` : '추첨 끝난 기록 없음'}
        />
        <Stat label="최종 조합 당첨" value={summary.picks ? prizeText : '-'} sub="5등 = 3개 적중" />
      </div>

      {summary.drawnInnings > 0 && summary.drawnInnings < 10 && (
        <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
          아직 {summary.drawnInnings}회차뿐이라 기대값과의 차이는 우연과 구분할 수 없습니다. 최소 10회차 이상 쌓인 뒤에 판단하세요.
        </p>
      )}

      {data.rounds.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          아직 기록이 없습니다. AI 분석 비서에서 유력수를 받거나, 조합을 인쇄 목록에 추가하면 여기에 쌓입니다.
        </p>
      ) : (
        <div className="space-y-3">
          {data.rounds.map((r) => (
            <RoundCard key={r.inning} r={r} />
          ))}
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">
        초록 = 당첨번호 적중, 노랑 = 보너스 번호. 무작위 기대값은 같은 개수를 아무렇게나 골랐을 때의 평균 적중 개수입니다.
      </p>
    </div>
  );
}
