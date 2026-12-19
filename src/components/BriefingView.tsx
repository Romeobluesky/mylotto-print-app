import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, LogIn, LogOut, RefreshCw, Sparkles } from 'lucide-react';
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
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ipc } from '@/ipc/client';
import { AiAssistant } from './AiAssistant';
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

/* 로또 공 색 (동행복권 기준) */
function ballClass(n: number): string {
  if (n <= 10) return 'bg-amber-400 text-white';
  if (n <= 20) return 'bg-sky-500 text-white';
  if (n <= 30) return 'bg-rose-500 text-white';
  if (n <= 40) return 'bg-slate-500 text-white';
  return 'bg-emerald-500 text-white';
}

function Ball({ n, size = 'md', dim = false }: { n: number; size?: 'sm' | 'md'; dim?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-bold tabular-nums',
        size === 'sm' ? 'h-6 w-6 text-[11px]' : 'h-8 w-8 text-sm',
        ballClass(n),
        dim && 'opacity-30',
      )}
    >
      {n}
    </span>
  );
}

function BallRow({ nums, empty = '없음' }: { nums: number[]; empty?: string }) {
  if (nums.length === 0) return <span className="text-xs text-muted-foreground">{empty}</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {nums.map((n) => (
        <Ball key={n} n={n} size="sm" />
      ))}
    </div>
  );
}

function Card({
  title,
  subtitle,
  error,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  error?: string | null;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('rounded-md border bg-card p-4', className)}>
      <header className="mb-3 flex items-baseline gap-2">
        <h2 className="text-sm font-bold">{title}</h2>
        {subtitle && <span className="text-xs text-muted-foreground">{subtitle}</span>}
      </header>
      {error ? <p className="text-xs text-destructive">{error}</p> : children}
    </section>
  );
}

/* ── AI 회차 브리핑 ── */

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

  const regenerate = () => {
    if (window.confirm('AI 브리핑을 다시 만들까요? AI 사용료가 약 100원 듭니다.')) void generate(true);
  };

  const c = briefing?.content;
  return (
    <section className="col-span-2 rounded-md border border-indigo-200 bg-indigo-50/40 p-4 dark:border-indigo-900 dark:bg-indigo-950/20">
      <header className="mb-2 flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-indigo-500" />
        <h2 className="text-sm font-bold">AI 브리핑{inning ? ` · ${inning}회` : ''}</h2>
        {state === 'ready' && briefing && (
          briefing.verified ? (
            <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-700">
              <CheckCircle2 className="h-3 w-3" />
              숫자 대조 통과
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800"
              title={briefing.issues.join('\n')}
            >
              <AlertTriangle className="h-3 w-3" />
              숫자 대조 실패 {briefing.issues.length}건
            </span>
          )
        )}
        {state === 'ready' && (
          <Button size="sm" variant="ghost" className="ml-auto h-7 gap-1 text-[11px]" onClick={regenerate}>
            <RefreshCw className="h-3 w-3" />
            다시 생성
          </Button>
        )}
      </header>

      {(state === 'loading' || state === 'generating') && (
        <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          {state === 'generating' ? 'AI 가 이번 회차 브리핑을 쓰는 중입니다. 30초쯤 걸립니다…' : '브리핑 확인 중…'}
        </div>
      )}
      {state === 'no-ai' && <p className="text-xs text-muted-foreground">WinSpot 서버에 AI 키가 설정되지 않아 브리핑을 만들 수 없습니다.</p>}
      {state === 'empty' && (
        <Button size="sm" variant="outline" className="h-7" onClick={() => void generate(false)}>
          AI 브리핑 만들기
        </Button>
      )}
      {state === 'error' && (
        <div className="flex items-center gap-2">
          <p className="text-xs text-destructive">{error}</p>
          <Button size="sm" variant="outline" className="h-7" onClick={() => void load()}>
            다시 시도
          </Button>
        </div>
      )}

      {state === 'ready' && c && (
        <div className="space-y-3">
          <p className="select-text text-sm font-semibold">{c.headline}</p>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5 rounded border bg-background p-2.5">
              <div className="text-[11px] font-bold text-muted-foreground">고정수 분석</div>
              <p className="select-text text-xs leading-relaxed">{c.hotcool.comment}</p>
              <div className="flex flex-wrap gap-1.5">
                {c.hotcool.highlights.map((h, i) => (
                  <span key={i} className="inline-flex items-center gap-1 text-[10px]">
                    <Ball n={h.num} size="sm" />
                    <span className={h.kind === 'hot' ? 'text-rose-600' : 'text-sky-600'}>
                      {h.preset ? `${presetName(h.preset)} ` : ''}
                      {h.kind.toUpperCase()}
                      {h.preset_count !== null ? ` ${h.preset_count}` : ''}
                    </span>
                  </span>
                ))}
              </div>
            </div>
            <div className="space-y-1.5 rounded border bg-background p-2.5">
              <div className="text-[11px] font-bold text-muted-foreground">통계 A / B / C</div>
              <p className="select-text text-xs leading-relaxed">{c.special.comment}</p>
              <div className="flex flex-wrap gap-1.5">
                {c.special.highlights.map((h, i) => (
                  <span key={i} className="inline-flex items-center gap-1 text-[10px]">
                    <Ball n={h.num} size="sm" />
                    <span className="font-semibold">{h.group}</span>
                  </span>
                ))}
              </div>
            </div>
            <div className="space-y-1.5 rounded border bg-background p-2.5">
              <div className="text-[11px] font-bold text-muted-foreground">홀짝추세</div>
              <p className="select-text text-xs leading-relaxed">{c.oddeven.comment}</p>
              <div className="flex flex-wrap gap-1">
                {c.oddeven.pattern.map((p, i) => (
                  <span key={i} className="rounded border px-1.5 py-0.5 text-[10px]">
                    {i + 1}자리 <b>{p}</b>
                  </span>
                ))}
              </div>
            </div>
          </div>
          {c.watch.length > 0 && (
            <ul className="select-text space-y-0.5 text-xs">
              {c.watch.map((w, i) => (
                <li key={i} className="flex gap-1.5">
                  <span className="text-indigo-500">•</span>
                  {w}
                </li>
              ))}
            </ul>
          )}
          {briefing && !briefing.verified && (
            <div className="rounded border border-amber-300 bg-amber-50 p-2 text-[11px] text-amber-800">
              <b>AI 가 쓴 숫자 일부가 데이터와 맞지 않습니다.</b> 아래 카드의 실제 데이터를 기준으로 보세요.
              <ul className="mt-1 list-disc pl-4">
                {briefing.issues.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          )}
          {briefing && (
            <p className="text-[10px] text-muted-foreground">
              {new Date(briefing.createdAt).toLocaleString('ko-KR')} 생성 · {briefing.model}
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
      <section className="col-span-2 rounded-md border border-dashed px-4 py-2.5 text-xs text-muted-foreground">
        {latestNo}회 복기: 지난 회차 기록이 없습니다. 이번 회차부터 AI 제안·인쇄 조합이 쌓이면 추첨 뒤 여기에 결과가 나옵니다.
      </section>
    );
  }

  const win = new Set(drawn?.numbers ?? []);
  const lines: { label: string; value: string }[] = [];
  if (round?.ai && round.ai.hitCount !== null) {
    lines.push({ label: 'AI 유력수', value: `${round.ai.numbers.length}개 중 ${round.ai.hitCount}개 적중 (무작위 기대 ${round.ai.expected})` });
  }
  if (highlighted.length > 0 && drawn) {
    const hit = highlighted.filter((n) => win.has(n));
    lines.push({ label: 'AI 브리핑 강조 번호', value: `${highlighted.length}개 중 ${hit.length}개 적중${hit.length ? ` (${hit.join(', ')})` : ''}` });
  }
  const printed = round?.prints.flatMap((p) => p.combos) ?? [];
  if (printed.length > 0) {
    const best = Math.max(...printed.map((c) => c.match ?? 0));
    const prizes = printed.filter((c) => c.rank).length;
    lines.push({ label: '실제 인쇄', value: `${printed.length}조합 · 최고 ${best}개 적중${prizes ? ` · 당첨 ${prizes}건` : ''}` });
  }

  return (
    <section className="col-span-2 rounded-md border bg-card px-4 py-3">
      <div className="mb-1.5 flex items-center gap-2">
        <h2 className="text-sm font-bold">{latestNo}회 복기</h2>
        {drawn ? <BallRow nums={drawn.numbers} /> : <span className="text-xs text-muted-foreground">당첨번호 없음</span>}
        {drawn?.bonus && <span className="text-[11px] text-muted-foreground">+ 보너스 {drawn.bonus}</span>}
        <span className="ml-auto text-[10px] text-muted-foreground">자세한 기록은 복기 탭</span>
      </div>
      {lines.length > 0 ? (
        <ul className="grid grid-cols-3 gap-2 text-xs">
          {lines.map((l) => (
            <li key={l.label} className="rounded border bg-background px-2 py-1.5">
              <div className="text-[10px] text-muted-foreground">{l.label}</div>
              <div className="font-medium">{l.value}</div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">이 회차에는 비교할 AI 제안·인쇄 기록이 없습니다.</p>
      )}
    </section>
  );
}

/* ── 로그인 ── */

function LoginForm({ status, onLoggedIn }: { status: WinspotStatus; onLoggedIn: (s: WinspotStatus) => void }) {
  const [serverUrl, setServerUrl] = useState(status.serverUrl);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username || !password) {
      setError('아이디와 비밀번호를 입력해 주세요.');
      return;
    }
    setBusy(true);
    setError('');
    const r = await ipc.winspotLogin(serverUrl, username, password);
    setBusy(false);
    setPassword('');
    if (r.ok) onLoggedIn(r.data);
    else setError(r.error);
  };

  return (
    <div className="flex h-full items-center justify-center p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-md border bg-card p-6">
        <div>
          <h1 className="text-base font-bold">WinSpot 로그인</h1>
          <p className="mt-1 text-xs text-muted-foreground">WinSpot 웹과 같은 아이디·비밀번호를 사용합니다.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ws-user">아이디</Label>
          <Input id="ws-user" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ws-pass">비밀번호</Label>
          <Input id="ws-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">서버 주소</summary>
          <Input className="mt-1.5" value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} />
        </details>
        {error && <p className="text-xs text-destructive">{error}</p>}
        <Button type="submit" className="w-full gap-1.5" disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
          로그인
        </Button>
      </form>
    </div>
  );
}

/* ── 섹션별 카드 ── */

function LatestDrawsCard({ s }: { s: Section<WinspotLatestDraws> }) {
  return (
    <Card title="최근 당첨번호" error={s.error}>
      <div className="space-y-1.5">
        {s.data?.draws.map((d) => (
          <div key={d.no} className="flex items-center gap-2">
            <span className="w-14 text-xs font-semibold tabular-nums">{d.no}회</span>
            <div className="flex gap-1">
              {d.numbers.map((n) => (
                <Ball key={n} n={n} size="sm" />
              ))}
            </div>
            {d.bonus != null && (
              <>
                <span className="text-xs text-muted-foreground">+</span>
                <Ball n={d.bonus} size="sm" />
              </>
            )}
            {d.date && <span className="ml-auto text-[11px] text-muted-foreground">{d.date}</span>}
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
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPresetKey(p.key)}
                  className={cn(
                    'rounded border px-2 py-0.5 text-[11px]',
                    p.key === key ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted',
                  )}
                >
                  {p.name}
                </button>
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
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: 45 }, (_, i) => i + 1).map((n) => {
                const c = counts.get(n) ?? { hot: 0, cool: 0 };
                const total = c.hot + c.cool;
                return (
                  <div
                    key={n}
                    title={`${n}번 — HOT ${c.hot}개 중심 / COOL ${c.cool}개 중심`}
                    className={cn(
                      'flex h-8 w-8 flex-col items-center justify-center rounded text-[11px] font-semibold tabular-nums',
                      total === 0 && 'bg-muted text-muted-foreground',
                      total > 0 && c.hot >= c.cool && 'bg-rose-100 text-rose-700',
                      total > 0 && c.cool > c.hot && 'bg-sky-100 text-sky-700',
                      total >= 3 && 'ring-2 ring-inset ring-current',
                    )}
                  >
                    {n}
                    {total > 0 && <span className="text-[9px] leading-none">{total}</span>}
                  </div>
                );
              })}
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
              빨강 = HOT 우세, 파랑 = COOL 우세, 숫자 = 잡힌 중심 수
              <br />
              테두리 = 3개 이상 중심 공통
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
      <span className="pt-1 text-xs text-muted-foreground">{label}</span>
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
          <table className="w-full text-xs">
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
                    <b className={p.prediction.oddEven === '홀' ? 'text-rose-600' : 'text-sky-600'}>
                      {p.prediction.oddEven}
                    </b>{' '}
                    <span className="text-muted-foreground">{pct(p.prediction.oddEvenConfidence)}</span>
                  </td>
                  <td className="py-1.5 text-center">
                    <b>{p.prediction.lowHigh}</b>{' '}
                    <span className="text-muted-foreground">{pct(p.prediction.lowHighConfidence)}</span>
                  </td>
                  <td className="py-1.5 text-center">
                    <span className={p.agree ? 'text-emerald-600' : 'text-amber-600'}>
                      {p.majority.oddEven}
                      {p.majority.lowHigh} {p.agree ? '일치' : '다름'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs">
            예측 패턴{' '}
            <b className="tracking-wider">{d.positions.map((p) => p.prediction.pattern).join(' · ')}</b>
          </p>
        </>
      )}
    </Card>
  );
}

/* ── 화면 ── */

export function BriefingView() {
  const [status, setStatus] = useState<WinspotStatus | null>(null);
  const [data, setData] = useState<BriefingData | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<'briefing' | 'ai' | 'review'>('briefing');

  const load = useCallback(async () => {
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

  const handleLogout = async () => {
    setData(null);
    setStatus(await ipc.winspotLogout());
  };

  if (!status) return null;
  if (!status.loggedIn) return <LoginForm status={status} onLoggedIn={setStatus} />;

  const nextNo = data?.draws.data?.nextNo;

  return (
    <div className="flex h-screen flex-col bg-muted/30">
      <header className="flex items-center gap-3 border-b bg-background px-5 py-3">
        <h1 className="text-base font-bold">WinSpot 분석{nextNo ? ` · ${nextNo}회` : ''}</h1>
        <nav className="flex gap-1">
          {(
            [
              ['briefing', '주력 지표 브리핑'],
              ['ai', 'AI 분석 비서'],
              ['review', '복기'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={cn(
                'rounded px-2.5 py-1 text-xs font-medium',
                tab === k ? 'bg-indigo-600 text-white' : 'text-muted-foreground hover:bg-muted',
              )}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {status.userName && <span className="text-xs text-muted-foreground">{status.userName}님</span>}
          <Button size="sm" variant="outline" className="h-8 gap-1.5" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            새로고침
          </Button>
          <Button size="sm" variant="ghost" className="h-8 gap-1.5" onClick={() => void handleLogout()}>
            <LogOut className="h-3.5 w-3.5" />
            로그아웃
          </Button>
        </div>
      </header>

      {/* AI 탭은 탭을 바꿔도 대화가 유지되도록 숨기기만 한다 */}
      <div className={cn('min-h-0 flex-1', tab !== 'ai' && 'hidden')}>
        <AiAssistant
          inning={data?.draws.data?.nextNo ?? null}
          oddeven={data?.oddeven.data ?? null}
          hotcool={data?.hotcool.data ?? null}
          special={data?.special.data ?? null}
        />
      </div>

      {tab === 'review' && (
        <div className="min-h-0 flex-1 overflow-auto p-5">
          <ReviewView />
        </div>
      )}

      <main className={cn('flex-1 overflow-auto p-5', tab !== 'briefing' && 'hidden')}>
        {!data ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            WinSpot 데이터를 불러오는 중…
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4">
            <AiBriefingCard inning={data.draws.data?.nextNo ?? null} presets={data.hotcool.data?.presets ?? []} />
            <LastRoundReview latestNo={data.draws.data ? data.draws.data.nextNo - 1 : null} />
            <HotCoolCard s={data.hotcool} />
            <SpecialCard s={data.special} />
            <OddEvenCard s={data.oddeven} />
            <LatestDrawsCard s={data.draws} />
          </div>
        )}
        <p className="mt-4 text-[11px] text-muted-foreground">
          모든 지표는 과거 추첨 결과의 통계이며, 다음 회차 당첨을 보장하지 않습니다.
        </p>
      </main>
    </div>
  );
}
