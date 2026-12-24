import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Bot,
  CheckCircle2,
  History,
  Layers,
  Loader2,
  LogOut,
  Newspaper,
  Printer,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type {
  WinspotReview,
  WinspotBriefing,
  WinspotBriefingResponse,
  WinspotHotCool,
  WinspotLatestDraws,
  WinspotOddEven,
  WinspotResult,
  WinspotSpecial,
  WinspotStatus,
} from '@shared/index';
import logoUrl from '@/assets/winspot-ci.png';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, type ConfirmContent } from '@/components/ui/confirm-dialog';
import { ipc } from '@/ipc/client';
import {
  Ball,
  BallRow,
  Chip,
  ChoiceButton,
  INDICATOR_CARD,
  IndicatorTitle,
  Panel,
  Traits,
  ballClass,
  ballFadedClass,
  type IndicatorKey,
} from './analysis/ui';
import { AiAssistant } from './AiAssistant';
import { LoginForm } from './LoginForm';
import { DeepAnalysisView } from './DeepAnalysisView';
import { UsageBadge, notifyUsageChanged } from './UsageBadge';
import { ProfilePhoto } from './ProfilePhoto';
import { ReviewView } from './ReviewView';
import { cn } from '@/lib/utils';

/**
 * WinSpot 분석 브리핑: 맨 위 AI 브리핑(회차마다 한 번 생성·저장) + 주력 지표 카드
 * 주력 지표 3가지 — 고정수 분석 / 통계 A·B·C / 홀짝추세 — 를 다음 회차 기준으로 한 화면에 보여준다.
 */

type Section<T> = { data: T | null; error: string | null };

interface BriefingData {
  draws: Section<WinspotLatestDraws>;
  hotcool: Section<WinspotHotCool>;
  special: Section<WinspotSpecial>;
  oddeven: Section<WinspotOddEven>;
}

function toSection<T>(r: WinspotResult<T>): Section<T> {
  return r.ok ? { data: r.data, error: null } : { data: null, error: r.error };
}

function Card({
  error,
  children,
  ...props
}: {
  title: string;
  subtitle?: string;
  error?: string | null;
  children?: React.ReactNode;
  className?: string;
}) {
  return <Panel {...props}>{error ? <p className="text-[13px] text-destructive">{error}</p> : children}</Panel>;
}

/* ── AI 회차 브리핑 ── */

const REGENERATE_CONFIRM: ConfirmContent = {
  icon: Sparkles,
  title: 'AI 브리핑을 다시 만들까요?',
  description: '지금 브리핑을 새로 쓴 내용으로 바꿉니다. AI 사용료가 조금 듭니다.',
  confirmLabel: '다시 만들기',
};

/** claude-opus-5-6 → Claude Opus 5.6 (저장된 브리핑을 실제로 쓴 모델) */
function modelName(id: string | null): string {
  const m = id?.match(/^claude-([a-z]+)-(\d+)-(\d{1,2})(?!\d)/);
  return m ? `Claude ${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}` : (id ?? '모델 정보 없음');
}

/** 브리핑 안의 지표 카드: 제목 → 근거 번호 → 설명 */
function InsightCard({
  indicator,
  comment,
  children,
}: {
  indicator: IndicatorKey;
  comment: string;
  children: React.ReactNode;
}) {
  return (
    <article className={cn('row-span-3 grid grid-rows-subgrid gap-y-0', INDICATOR_CARD)}>
      <IndicatorTitle indicator={indicator} />
      <div className="space-y-2.5 py-4">{children}</div>
      <p className="select-text border-t pt-3.5 text-sm leading-relaxed text-foreground/85">{comment}</p>
    </article>
  );
}

function EvidenceRow({
  label,
  note,
  labelClass,
  children,
}: {
  label: string;
  note?: string;
  labelClass?: string;
  children: React.ReactNode[];
}) {
  return (
    <div className="grid grid-cols-[62px_1fr] gap-2">
      <span className="flex h-7 items-center gap-1.5 text-xs">
        <b className={cn('font-semibold', labelClass)}>{label}</b>
        {note && <span className="text-muted-foreground">{note}</span>}
      </span>
      <div className="flex min-h-7 flex-wrap items-center gap-1.5">
        {children.length > 0 ? children : <span className="text-xs text-muted-foreground">강조 번호 없음</span>}
      </div>
    </div>
  );
}

function AiBriefingCard({ inning, presets }: { inning: number | null; presets: { key: string; name: string }[] }) {
  const [briefing, setBriefing] = useState<WinspotBriefing | null>(null);
  const [state, setState] = useState<'loading' | 'generating' | 'ready' | 'empty' | 'error' | 'no-ai'>('loading');
  const [error, setError] = useState('');
  const autoTried = useRef<number | null>(null);

  const presetName = (k: string | null) => (k ? (presets.find((p) => p.key === k)?.name ?? k) : null);

  const generate = useCallback(
    async (force: boolean) => {
      if (!inning) return;
      setState('generating');
      setError('');
      const r = await ipc.winspotGenerateBriefing(inning, force);
      notifyUsageChanged();
      if (r.ok && r.data.briefing) {
        setBriefing(r.data.briefing);
        setState('ready');
      } else {
        setError(r.ok ? '브리핑을 받지 못했습니다.' : r.error);
        setState('error');
      }
    },
    [inning],
  );

  const load = useCallback(async () => {
    if (!inning) return;
    setState('loading');
    const r = await ipc.winspotGet<WinspotBriefingResponse>(`/api/app/briefing?inning=${inning}`);
    if (!r.ok) {
      setError(r.error);
      setState('error');
      return;
    }
    if (r.data.briefing) {
      setBriefing(r.data.briefing);
      setState('ready');
    } else if (!r.data.aiReady) {
      setState('no-ai');
    } else if (autoTried.current !== inning) {
      // 회차마다 처음 한 번은 자동으로 만든다 (서버가 저장하므로 이후에는 비용이 들지 않음)
      autoTried.current = inning;
      void generate(false);
    } else {
      setState('empty');
    }
  }, [inning, generate]);

  useEffect(() => {
    void load();
  }, [load]);

  const [confirmOpen, setConfirmOpen] = useState(false);

  const c = briefing?.content;
  return (
    <section className="col-span-2 rounded-xl border bg-card p-5">
      <ConfirmDialog
        content={confirmOpen ? REGENERATE_CONFIRM : null}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          void generate(true);
        }}
      />
      <header className="mb-2 flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-primary" />
        <h2 className="text-[15px] font-semibold">AI 브리핑{inning ? ` · ${inning}회` : ''}</h2>
        {state === 'ready' && briefing && (
          briefing.verified ? (
            <Chip tone="good">
              <CheckCircle2 className="h-3 w-3" />
              숫자 대조 통과
            </Chip>
          ) : (
            <Chip tone="warn" title={briefing.issues.join('\n')}>
              <AlertTriangle className="h-3 w-3" />
              숫자 대조 실패 {briefing.issues.length}건
            </Chip>
          )
        )}
        {state === 'ready' && (
          <Button size="sm" variant="ghost" className="ml-auto h-7 gap-1 text-xs" onClick={() => setConfirmOpen(true)}>
            <RefreshCw className="h-3 w-3" />
            다시 생성
          </Button>
        )}
      </header>

      {(state === 'loading' || state === 'generating') && (
        <div className="flex items-center gap-2 py-4 text-[13px] text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          {state === 'generating' ? 'AI 가 이번 회차 브리핑을 쓰는 중입니다. 1분쯤 걸립니다…' : '브리핑 확인 중…'}
        </div>
      )}
      {state === 'no-ai' && <p className="text-[13px] text-muted-foreground">WinSpot 서버에 AI 키가 설정되지 않아 브리핑을 만들 수 없습니다.</p>}
      {state === 'empty' && (
        <Button size="sm" variant="outline" className="h-7" onClick={() => void generate(false)}>
          AI 브리핑 만들기
        </Button>
      )}
      {state === 'error' && (
        <div className="flex items-center gap-2">
          <p className="text-[13px] text-destructive">{error}</p>
          <Button size="sm" variant="outline" className="h-7" onClick={() => void load()}>
            다시 시도
          </Button>
        </div>
      )}

      {state === 'ready' && c && (
        <div className="space-y-4">
          <p className="select-text text-xl font-semibold leading-snug [text-wrap:balance]">{c.headline}</p>
          {/* 카드 3장의 제목 · 근거 번호 · 설명 줄을 subgrid 로 서로 맞춘다 */}
          <div className="grid grid-cols-3 grid-rows-[auto_auto_1fr] gap-x-4">
            <InsightCard indicator="hotcool" comment={c.hotcool.comment}>
              {(['hot', 'cool'] as const).map((kind) => (
                <EvidenceRow key={kind} label={kind.toUpperCase()} labelClass={kind === 'hot' ? 'text-rose-300' : 'text-sky-300'}>
                  {c.hotcool.highlights
                    .filter((h) => h.kind === kind)
                    .map((h, i) => (
                      <span key={i} className="inline-flex items-center gap-1.5 rounded-full bg-muted py-0.5 pl-0.5 pr-2.5 text-xs">
                        <Ball n={h.num} size="sm" />
                        {h.preset ? presetName(h.preset) : h.preset_count !== null ? `${h.preset_count}개 중심` : null}
                      </span>
                    ))}
                </EvidenceRow>
              ))}
            </InsightCard>
            <InsightCard indicator="special" comment={c.special.comment}>
              {(['A', 'B', 'C'] as const).map((g) => (
                <EvidenceRow key={g} label={g} note={GROUP_NAME[g]}>
                  {c.special.highlights
                    .filter((h) => h.group === g)
                    .map((h) => (
                      <Ball key={h.num} n={h.num} size="sm" />
                    ))}
                </EvidenceRow>
              ))}
            </InsightCard>
            <InsightCard indicator="oddeven" comment={c.oddeven.comment}>
              <ol className="grid grid-cols-6 gap-1.5">
                {c.oddeven.pattern.map((p, i) => (
                  <li key={i} className="flex flex-col items-center gap-2 rounded-lg bg-muted py-2">
                    <span className="text-xs text-muted-foreground">{i + 1}자리</span>
                    <Traits value={p} vertical />
                  </li>
                ))}
              </ol>
            </InsightCard>
          </div>
          {c.watch.length > 0 && (
            <div className="grid grid-cols-[auto_1fr] gap-x-5 px-1 text-sm">
              <h3 className="font-semibold">짚어 볼 점</h3>
              <ul className="select-text space-y-1.5 leading-relaxed text-foreground/85">
                {c.watch.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}
          {briefing && !briefing.verified && (
            <div className="rounded-lg bg-amber-400/10 p-3 text-[13px] text-amber-200">
              <b>AI 가 쓴 숫자 일부가 데이터와 맞지 않습니다.</b> 아래 카드의 실제 데이터를 기준으로 보세요.
              <ul className="mt-1 list-disc pl-4">
                {briefing.issues.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          )}
          {briefing && (
            <p className="text-xs text-muted-foreground">
              {new Date(briefing.createdAt).toLocaleString('ko-KR')} 생성 · {modelName(briefing.model)}
              {briefing.attempts > 1 ? ` · 숫자 대조 후 ${briefing.attempts}번째에 완성` : ''} · 회차마다 한 번 만들어 저장하므로 다시 열어도 비용이 들지 않습니다.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/* ── 지난 회차 복기 요약 ── */

function LastRoundReview({ latestNo }: { latestNo: number | null }) {
  const [review, setReview] = useState<WinspotReview | null>(null);
  const [prevBriefing, setPrevBriefing] = useState<WinspotBriefing | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!latestNo) return;
    let alive = true;
    void Promise.all([
      ipc.winspotGet<WinspotReview>('/api/app/review?limit=10'),
      ipc.winspotGet<WinspotBriefingResponse>(`/api/app/briefing?inning=${latestNo}`),
    ]).then(([r, b]) => {
      if (!alive) return;
      setReview(r.ok ? r.data : null);
      setPrevBriefing(b.ok ? b.data.briefing : null);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, [latestNo]);

  if (!loaded || !latestNo) return null;
  const round = review?.rounds.find((r) => r.inning === latestNo && r.drawn) ?? null;
  const drawn = round?.drawn ?? null;
  // 지난 회차 AI 브리핑이 강조한 번호 (고정수·통계)
  const highlighted = prevBriefing
    ? [...new Set([...prevBriefing.content.hotcool.highlights.map((h) => h.num), ...prevBriefing.content.special.highlights.map((h) => h.num)])]
    : [];

  if (!round && highlighted.length === 0) {
    return (
      <section className="col-span-2 rounded-xl border border-dashed px-5 py-3 text-[13px] text-muted-foreground">
        {latestNo}회 복기: 지난 회차 기록이 없습니다. 이번 회차부터 AI 제안·인쇄 조합이 쌓이면 추첨 뒤 여기에 결과가 나옵니다.
      </section>
    );
  }

  const win = new Set(drawn?.numbers ?? []);
  const lines: { label: string; value: string }[] = [];
  if (round?.ai && round.ai.hitCount !== null) {
    lines.push({ label: round.ai.practice ? 'AI 유력수 (추첨 뒤 연습)' : 'AI 유력수', value: `${round.ai.numbers.length}개 중 ${round.ai.hitCount}개 적중 (무작위 기대 ${round.ai.expected})` });
  }
  if (highlighted.length > 0 && drawn) {
    const hit = highlighted.filter((n) => win.has(n));
    lines.push({ label: 'AI 브리핑 강조 번호', value: `${highlighted.length}개 중 ${hit.length}개 적중${hit.length ? ` (${hit.join(', ')})` : ''}` });
  }
  const printed = round?.prints.filter((p) => !p.practice).flatMap((p) => p.combos) ?? [];
  if (printed.length > 0) {
    const best = Math.max(...printed.map((c) => c.match ?? 0));
    const prizes = printed.filter((c) => c.rank).length;
    lines.push({ label: '실제 인쇄', value: `${printed.length}조합 · 최고 ${best}개 적중${prizes ? ` · 당첨 ${prizes}건` : ''}` });
  }

  return (
    <section className="col-span-2 rounded-xl border bg-card px-5 py-4">
      <div className="mb-1.5 flex items-center gap-2">
        <h2 className="text-[15px] font-semibold">{latestNo}회 복기</h2>
        {drawn ? <BallRow nums={drawn.numbers} /> : <span className="text-[13px] text-muted-foreground">당첨번호 없음</span>}
        {drawn?.bonus && <span className="text-xs text-muted-foreground">+ 보너스 {drawn.bonus}</span>}
        <span className="ml-auto text-xs text-muted-foreground">자세한 기록은 복기 탭</span>
      </div>
      {lines.length > 0 ? (
        <ul className="grid grid-cols-3 gap-2 text-[13px]">
          {lines.map((l) => (
            <li key={l.label} className="rounded-lg bg-muted/50 px-3 py-2">
              <div className="text-xs text-muted-foreground">{l.label}</div>
              <div className="font-medium">{l.value}</div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-muted-foreground">이 회차에는 비교할 AI 제안·인쇄 기록이 없습니다.</p>
      )}
    </section>
  );
}

/* ── 섹션별 카드 ── */

function LatestDrawsCard({ s }: { s: Section<WinspotLatestDraws> }) {
  return (
    <Card title="최근 당첨번호" error={s.error}>
      <div className="space-y-1.5">
        {s.data?.draws.map((d) => (
          <div key={d.no} className="flex items-center gap-2">
            <span className="w-14 text-[13px] font-semibold tabular-nums">{d.no}회</span>
            <div className="flex gap-1">
              {d.numbers.map((n) => (
                <Ball key={n} n={n} size="sm" />
              ))}
            </div>
            {d.bonus != null && (
              <>
                <span className="text-[13px] text-muted-foreground">+</span>
                <Ball n={d.bonus} size="sm" />
              </>
            )}
            {d.date && <span className="ml-auto text-xs text-muted-foreground">{d.date}</span>}
          </div>
        ))}
      </div>
    </Card>
  );
}

function HotCoolCard({ s }: { s: Section<WinspotHotCool> }) {
  const [presetKey, setPresetKey] = useState<string>('');
  const data = s.data;
  const key = presetKey || data?.presets[0]?.key || '';

  const presetName = data?.presets.find((p) => p.key === key)?.name ?? '';
  const hot = data?.hot[key] ?? [];
  const cool = data?.cool[key] ?? [];

  /* 45개 번호판: 몇 개 중심에서 HOT/COOL 로 잡혔는지 */
  const counts = useMemo(() => {
    const m = new Map<number, { hot: number; cool: number }>();
    for (const n of data?.numbers ?? []) m.set(n.num, { hot: n.hotIn.length, cool: n.coolIn.length });
    return m;
  }, [data]);

  return (
    <Card
      title="고정수 분석"
      subtitle={data ? `${data.inning}회 예상 · ${data.baseNo}회까지 데이터 · HOT/COOL` : undefined}
      error={s.error}
      className="col-span-2"
    >
      {data && (
        <div className="grid grid-cols-[1fr_auto] gap-5">
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1">
              {data.presets.map((p) => (
                <ChoiceButton
                  key={p.key}
                  selected={p.key === key}
                  onClick={() => setPresetKey(p.key)}
                >
                  {p.name}
                </ChoiceButton>
              ))}
            </div>
            <Row label={`HOT · ${presetName}`}>
              <BallRow nums={hot} />
            </Row>
            <Row label={`COOL · ${presetName}`}>
              <BallRow nums={cool} />
            </Row>
            <Row label="여러 중심 공통 (3~6)">
              <BallRow nums={data.consensus} />
            </Row>
            <Row label="여러 중심 공통 (1~2)">
              <BallRow nums={data.weak} />
            </Row>
            <Row label="중심기준 외 독립수">
              <BallRow nums={data.neutral} />
            </Row>
          </div>

          <div>
            <div className="grid grid-cols-7 gap-2.5">
              {Array.from({ length: 45 }, (_, i) => i + 1).map((n) => {
                const c = counts.get(n) ?? { hot: 0, cool: 0 };
                const total = c.hot + c.cool;
                return (
                  <div
                    key={n}
                    title={`${n}번 — HOT ${c.hot}개 중심 / COOL ${c.cool}개 중심`}
                    className={cn(
                      'flex h-10 w-10 flex-col items-center justify-center rounded-md text-sm font-semibold leading-tight tabular-nums',
                      total > 0 ? ballClass(n) : ballFadedClass(n),
                      total >= 3 && 'ring-2 ring-white ring-offset-1 ring-offset-card',
                    )}
                  >
                    {n}
                    {total > 0 && (
                      <span className="text-xs font-medium leading-none">
                        {c.cool > c.hot ? 'C' : 'H'}
                        {total}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              H = HOT 우세, C = COOL 우세, 숫자 = 잡힌 중심 수
              <br />
              흰 테두리 = 3개 이상 중심 공통, 흐림 = 잡힌 중심 없음
            </p>
          </div>
        </div>
      )}
    </Card>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[150px_1fr] items-start gap-2">
      <span className="pt-1 text-[13px] text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function SpecialCard({ s }: { s: Section<WinspotSpecial> }) {
  const d = s.data;
  return (
    <Card
      title="통계 A / B / C"
      subtitle={d ? `${d.inning}회 · 최근 ${d.windowWeeks}주 출현이격` : undefined}
      error={s.error}
    >
      {d && (
        <div className="space-y-3">
          <Row label={`A · WARM (${d.a.length})`}>
            <BallRow nums={d.a} />
          </Row>
          <Row label={`B · HOT (${d.b.length})`}>
            <BallRow nums={d.b} />
          </Row>
          <Row label={`C · COOL (${d.c.length})`}>
            <BallRow nums={d.c} />
          </Row>
        </div>
      )}
    </Card>
  );
}

function OddEvenCard({ s }: { s: Section<WinspotOddEven> }) {
  const d = s.data;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <Card
      title="홀짝추세"
      subtitle={d ? `${d.inning}회 예측 · 세로 ${d.line} × 가로 ${d.forget} (직전 ${d.windowSize}회)` : undefined}
      error={s.error}
    >
      {d && (
        <>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-muted-foreground">
                <th className="py-1 text-left font-normal">포지션</th>
                <th className="py-1 font-normal">홀짝</th>
                <th className="py-1 font-normal">저고</th>
                <th className="py-1 font-normal">다수파</th>
              </tr>
            </thead>
            <tbody>
              {d.positions.map((p) => (
                <tr key={p.position} className="border-t">
                  <td className="py-1.5 font-semibold">{p.position}번째</td>
                  <td className="py-1.5 text-center">
                    <span className="inline-flex items-center gap-1.5">
                      <Traits value={p.prediction.oddEven} />
                      <span className="text-muted-foreground">{pct(p.prediction.oddEvenConfidence)}</span>
                    </span>
                  </td>
                  <td className="py-1.5 text-center">
                    <span className="inline-flex items-center gap-1.5">
                      <Traits value={p.prediction.lowHigh} />
                      <span className="text-muted-foreground">{pct(p.prediction.lowHighConfidence)}</span>
                    </span>
                  </td>
                  <td className="py-1.5 text-center">
                    <span className={p.agree ? 'text-emerald-300' : 'text-amber-200'}>
                      {p.majority.oddEven}
                      {p.majority.lowHigh} {p.agree ? '일치' : '다름'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 flex flex-wrap items-center gap-2.5 text-[13px]">
            예측 패턴
            {d.positions.map((p) => (
              <Traits key={p.position} value={p.prediction.pattern} />
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

/* ── 지표가 겹치는 번호: 고정수 3개 중심 이상 번호에 통계 A/B/C 방향을 맞춰 본다 ── */

const OVERLAP_MAX = 8;
const GROUP_NAME = { A: 'WARM', B: 'HOT', C: 'COOL' } as const;

function OverlapCard({ hotcool, special }: { hotcool: Section<WinspotHotCool>; special: Section<WinspotSpecial> }) {
  const rows = useMemo(() => {
    const sp = special.data;
    if (!hotcool.data || !sp) return [];
    const groupOf = (n: number): keyof typeof GROUP_NAME | null =>
      sp.a.includes(n) ? 'A' : sp.b.includes(n) ? 'B' : sp.c.includes(n) ? 'C' : null;
    return hotcool.data.numbers
      .filter((n) => n.hotIn.length !== n.coolIn.length)
      .map((n) => {
        const side = n.hotIn.length > n.coolIn.length ? ('HOT' as const) : ('COOL' as const);
        const group = groupOf(n.num);
        return {
          num: n.num,
          side,
          count: Math.max(n.hotIn.length, n.coolIn.length),
          group,
          same: !!group && GROUP_NAME[group] === side,
        };
      })
      .filter((r) => r.count >= 3)
      .sort((a, b) => b.count - a.count || Number(b.same) - Number(a.same) || a.num - b.num)
      .slice(0, OVERLAP_MAX);
  }, [hotcool.data, special.data]);

  return (
    <Card title="지표가 겹치는 번호" subtitle="고정수 중심이 많은 순" error={hotcool.error ?? special.error}>
      {rows.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">3개 이상 중심에서 잡힌 번호가 없습니다.</p>
      ) : (
        <>
          <ul className="grid grid-flow-col grid-cols-2 grid-rows-4 gap-x-6 gap-y-1.5">
            {rows.map((r) => (
              <li key={r.num} className="flex items-center gap-2 text-[13px]">
                <Ball n={r.num} size="sm" />
                <span className="whitespace-nowrap">
                  <b className={r.side === 'HOT' ? 'text-rose-300' : 'text-sky-300'}>{r.side}</b> {r.count}개 중심
                </span>
                {r.group && (
                  <span className="ml-auto whitespace-nowrap">
                    <Chip tone={r.same ? 'good' : 'neutral'}>
                      {r.group} · {GROUP_NAME[r.group]}
                    </Chip>
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">초록 = 고정수와 통계 A/B/C의 방향이 같은 번호</p>
        </>
      )}
    </Card>
  );
}

/* ── 화면 ── */

const TABS = [
  { key: 'briefing', label: '브리핑', icon: Newspaper },
  { key: 'deep', label: '심층 분석', icon: Layers },
  { key: 'ai', label: 'AI 비서', icon: Bot },
  { key: 'review', label: '복기', icon: History },
] as const;

/** 스크롤 영역. 조금 내려가면 오른쪽 아래에 맨 위로 가는 버튼이 나온다 */
function ScrollPane({ hidden, children }: { hidden?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const toTop = () => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    ref.current?.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  };
  return (
    <main className={cn('relative min-h-0 flex-1', hidden && 'hidden')}>
      <div
        ref={ref}
        className="absolute inset-0 overflow-auto p-5"
        onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 200)}
      >
        {children}
      </div>
      {scrolled && (
        <button
          type="button"
          onClick={toTop}
          title="맨 위로"
          aria-label="맨 위로"
          className="absolute bottom-6 right-6 flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-black/40 transition-colors hover:bg-primary/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <ArrowUp className="h-5 w-5" />
        </button>
      )}
    </main>
  );
}

/** 이보다 오래된 데이터는 창을 다시 열 때 새로 불러온다 */
const STALE_MS = 60 * 60 * 1000;
/** 창을 켜 둔 동안 회차가 바뀌었는지 확인하는 간격 */
const ROUND_CHECK_MS = 5 * 60 * 1000;

export function BriefingView() {
  const [status, setStatus] = useState<WinspotStatus | null>(null);
  const [data, setData] = useState<BriefingData | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('briefing');

  const loadedAt = useRef(0);
  /** 화면에 보이는 회차. 회차 확인에서 비교한다 */
  const shownNo = useRef<number | null>(null);
  const checking = useRef(false);
  /** 켜 둔 동안 바뀐 회차 안내 */
  const [changedTo, setChangedTo] = useState<number | null>(null);

  const load = useCallback(async () => {
    loadedAt.current = Date.now();
    setLoading(true);
    const [draws, hotcool, special, oddeven] = await Promise.all([
      ipc.winspotGet<WinspotLatestDraws>('/api/app/draws/latest?count=5'),
      ipc.winspotGet<WinspotHotCool>('/api/app/hotcool'),
      ipc.winspotGet<WinspotSpecial>('/api/app/special'),
      ipc.winspotGet<WinspotOddEven>('/api/app/trends/oddeven'),
    ]);
    setLoading(false);
    if ([draws, hotcool, special, oddeven].some((r) => !r.ok && r.needLogin)) {
      const next = await ipc.winspotStatus();
      if (!next.loggedIn) {
        // 로그인이 풀렸으면 로그인 화면으로
        setStatus(next);
        setData(null);
        return;
      }
    }
    if (draws.ok) shownNo.current = draws.data.nextNo;
    setData({
      draws: toSection(draws),
      hotcool: toSection(hotcool),
      special: toSection(special),
      oddeven: toSection(oddeven),
    });
  }, []);

  useEffect(() => {
    void ipc.winspotStatus().then(setStatus);
  }, []);

  useEffect(() => {
    if (status?.loggedIn) void load();
  }, [status?.loggedIn, load]);

  // 켜 두거나 트레이에 둔 사이 회차가 바뀌면(일요일 새벽) 새로 불러온다.
  // 지난 회차 화면에서 만든 조합이 엉뚱한 회차로 기록되지 않게 한다
  useEffect(() => {
    if (!status?.loggedIn) return;
    const check = async () => {
      if (document.visibilityState !== 'visible' || checking.current) return;
      checking.current = true;
      try {
        const r = await ipc.winspotGet<WinspotLatestDraws>('/api/app/draws/latest?count=1');
        if (!r.ok) return; // 연결이 끊겼으면 다음 확인 때 다시 본다
        const before = shownNo.current;
        if (before === r.data.nextNo) return;
        await load();
        if (before !== null) setChangedTo(r.data.nextNo);
      } finally {
        checking.current = false;
      }
    };
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - loadedAt.current > STALE_MS) {
        const before = shownNo.current;
        void load().then(() => {
          if (before !== null && shownNo.current !== before) setChangedTo(shownNo.current);
        });
      } else void check();
    };
    const timer = setInterval(() => void check(), ROUND_CHECK_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [status?.loggedIn, load]);

  const handleLogout = async () => {
    setData(null);
    shownNo.current = null;
    setChangedTo(null);
    setStatus(await ipc.winspotLogout());
  };

  if (!status) return null;
  if (!status.loggedIn) {
    return (
      <div className="winspot h-screen bg-background text-foreground">
        <LoginForm status={status} onLoggedIn={setStatus} onPrintOnly={() => void ipc.openPrintWindow()} />
      </div>
    );
  }

  const nextNo = data?.draws.data?.nextNo;

  return (
    <div className="winspot flex h-screen flex-col bg-background text-foreground">
      <header className="flex h-14 shrink-0 items-center gap-6 border-b px-5">
        <h1 className="flex shrink-0 items-center gap-3">
          <img src={logoUrl} alt="WinSpot" width={109} height={20} className="h-5 w-auto" />
          {nextNo && (
            <span className="border-l pl-3 text-base font-semibold tabular-nums">{nextNo}회</span>
          )}
        </h1>
        <nav className="flex gap-1.5">
          {TABS.map(({ key: k, label, icon: Icon }) => (
            <button
              key={k}
              type="button"
              aria-current={tab === k ? 'page' : undefined}
              onClick={() => setTab(k)}
              className={cn(
                'flex h-9 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                tab === k
                  ? 'bg-primary font-semibold text-primary-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <Icon className="h-4 w-4" aria-hidden />
              {label}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <UsageBadge refreshKey={tab} />
          <Button size="sm" variant="outline" className="mr-3 h-9 gap-2" onClick={() => void ipc.openPrintWindow()}>
            <Printer className="h-4 w-4" />
            마킹 인쇄
          </Button>
          {status.userName && <span className="mr-2 hidden whitespace-nowrap text-[13px] text-muted-foreground xl:inline">{status.userName}님</span>}
          <span className="mr-2">
            <ProfilePhoto status={status} onChange={setStatus} />
          </span>
          <Button size="icon" variant="ghost" className="h-9 w-9" onClick={() => void load()} disabled={loading} title="새로고침" aria-label="새로고침">
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
          </Button>
          <Button size="icon" variant="ghost" className="h-9 w-9" onClick={() => void handleLogout()} title="로그아웃" aria-label="로그아웃">
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </header>

      {changedTo !== null && (
        <div role="status" className="flex shrink-0 items-center gap-3 border-b bg-primary/15 px-5 py-2 text-[13px]">
          {changedTo - 1}회 당첨번호가 등록되어 {changedTo}회 데이터로 바꿨습니다.
          <button type="button" className="ml-auto text-xs text-muted-foreground underline" onClick={() => setChangedTo(null)}>
            닫기
          </button>
        </div>
      )}

      {/* AI 탭은 탭을 바꿔도 대화가 유지되도록 숨기기만 한다 */}
      <div className={cn('min-h-0 flex-1', tab !== 'ai' && 'hidden')}>
        <AiAssistant
          inning={data?.draws.data?.nextNo ?? null}
          oddeven={data?.oddeven.data ?? null}
          hotcool={data?.hotcool.data ?? null}
          special={data?.special.data ?? null}
        />
      </div>

      {tab === 'deep' && (
        <ScrollPane key={`deep-${nextNo}`}>
          <DeepAnalysisView />
        </ScrollPane>
      )}

      {tab === 'review' && (
        <ScrollPane key={`review-${nextNo}`}>
          <ReviewView />
        </ScrollPane>
      )}

      <ScrollPane hidden={tab !== 'briefing'}>
        {!data ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            WinSpot 데이터를 불러오는 중…
          </div>
        ) : (
          <div className="mx-auto grid max-w-6xl grid-cols-2 gap-4">
            <AiBriefingCard inning={data.draws.data?.nextNo ?? null} presets={data.hotcool.data?.presets ?? []} />
            <LastRoundReview latestNo={data.draws.data ? data.draws.data.nextNo - 1 : null} />
            <HotCoolCard s={data.hotcool} />
            <SpecialCard s={data.special} />
            <OddEvenCard s={data.oddeven} />
            <LatestDrawsCard s={data.draws} />
            <OverlapCard hotcool={data.hotcool} special={data.special} />
          </div>
        )}
        <p className="mx-auto mt-4 max-w-6xl text-xs text-muted-foreground">
          모든 지표는 과거 추첨 결과의 통계이며, 다음 회차 당첨을 보장하지 않습니다.
        </p>
      </ScrollPane>
    </div>
  );
}
