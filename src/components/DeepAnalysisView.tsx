import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, Loader2, RefreshCw, Wand2 } from 'lucide-react';
import type { PositionRule, WinspotCategory, WinspotDeepAnalysis, WinspotDeepResponse, WinspotGenerateResult } from '@shared/index';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { ipc } from '@/ipc/client';
import { cn } from '@/lib/utils';
import { Ball, BallRow, Chip, ChoiceButton, Panel } from './analysis/ui';

/**
 * 심층 분석
 * 볼 카테고리를 고르면 AI 가 주력 지표와 종합해 일치 번호 · 엇갈리는 번호 · 조합 조건을 정리한다.
 * 분석은 서버에서 만들어 저장하므로, 창을 닫거나 탭을 옮겨도 이어진다.
 */

const STORAGE_KEY = 'winspot.deep.categories';
const DEFAULT_KEYS = ['carryover', 'consecutive', 'extinction', 'position', 'frequency', 'unseen', 'enddigit'];
const POLL_MS = 4000;

function loadSelection(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as unknown;
    return Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string') : DEFAULT_KEYS;
  } catch {
    return DEFAULT_KEYS;
  }
}

/* ── 카테고리 선택 ── */

function CategoryPicker({
  categories,
  selected,
  onChange,
  disabled,
}: {
  categories: WinspotCategory[];
  selected: string[];
  onChange: (keys: string[]) => void;
  disabled: boolean;
}) {
  const toggle = (key: string) => onChange(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]);
  return (
    <div className="space-y-2">
      {(
        [
          ['number', '번호를 고를 때'],
          ['combo', '조합을 거를 때'],
        ] as const
      ).map(([use, label]) => (
        <div key={use} className="grid grid-cols-[96px_1fr] items-start gap-2">
          <span className="pt-1.5 text-[13px] text-muted-foreground">{label}</span>
          <div className="flex flex-wrap gap-1.5">
            {categories
              .filter((c) => c.use === use)
              .map((c) => (
                <ChoiceButton
                  key={c.key}
                  title={c.desc}
                  selected={selected.includes(c.key)}
                  disabled={disabled}
                  onClick={() => toggle(c.key)}
                >
                  {c.name}
                </ChoiceButton>
              ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ── 조합 만들기 ── */

function ComboMaker({ analysis }: { analysis: WinspotDeepAnalysis }) {
  const c = analysis.content;
  const pool = useMemo(() => c.agree.map((a) => a.num).sort((a, b) => a - b), [c]);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [useRules, setUseRules] = useState(true);
  const [count, setCount] = useState('10');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<WinspotGenerateResult | null>(null);
  const [checked, setChecked] = useState<Set<number>>(new Set());

  const hasRules = c.position_rules.some((r) => r !== '선택');
  const flip = <T,>(set: Set<T>, v: T) => {
    const next = new Set(set);
    if (!next.delete(v)) next.add(v);
    return next;
  };

  const generate = async () => {
    setError('');
    setMessage('');
    const n = Number(count);
    if (!Number.isInteger(n) || n < 1 || n > 50) return setError('조합 수는 1~50 사이로 입력해 주세요.');
    setBusy(true);
    const r = await ipc.winspotGenerate({
      pool,
      count: n,
      positionRules: useRules && hasRules ? (c.position_rules as PositionRule[]) : undefined,
      conditions: c.conditions.filter((x) => !off.has(x.kind)).map(({ kind, min, max }) => ({ kind, min, max })),
    });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setResult(r.data);
    setChecked(new Set(r.data.combinations.map((_, i) => i)));
  };

  const addToPrint = async () => {
    const combos = (result?.combinations ?? []).filter((_, i) => checked.has(i)).map((x) => x.numbers);
    if (combos.length === 0) return;
    await ipc.addToPrintList(combos);
    const rec = await ipc.winspotRecordPicks({ inning: analysis.inning, label: '심층 분석', pool, combos });
    setMessage(`${combos.length}개 조합을 인쇄 목록에 추가했습니다.`);
    setError(rec.ok ? '' : `인쇄 목록에는 추가했지만 복기 기록은 저장하지 못했습니다: ${rec.error}`);
  };

  return (
    <Panel title="조합 만들기" subtitle="쓰지 않을 조건은 끄세요">
      <div className="grid grid-cols-2 gap-x-8 gap-y-3">
        {c.conditions.map((x) => (
          <label key={x.kind} className="flex cursor-pointer items-start gap-2.5">
            <Checkbox className="mt-0.5" checked={!off.has(x.kind)} onCheckedChange={() => setOff((s) => flip(s, x.kind))} />
            <span className="min-w-0">
              <span className="text-sm font-medium tabular-nums">
                {x.label} {x.min === x.max ? x.min : `${x.min}~${x.max}`}
              </span>
              {x.randomPct !== null && <span className="ml-2 text-xs text-muted-foreground">무작위로도 {x.randomPct}%</span>}
              <span className="mt-0.5 block text-[13px] leading-relaxed text-muted-foreground">{x.reason}</span>
            </span>
          </label>
        ))}
        {hasRules && (
          <label className="flex cursor-pointer items-start gap-2.5">
            <Checkbox className="mt-0.5" checked={useRules} onCheckedChange={(v) => setUseRules(v === true)} />
            <span className="min-w-0">
              <span className="text-sm font-medium">
                {c.position_rules.flatMap((r, i) => (r === '선택' ? [] : [`${i + 1}자리 ${r}`])).join(', ')}
              </span>
              <span className="mt-0.5 block text-[13px] leading-relaxed text-muted-foreground">{c.position_reason}</span>
            </span>
          </label>
        )}
        {c.conditions.length === 0 && !hasRules && <p className="text-[13px] text-muted-foreground">이번 회차에는 따로 걸 조건이 없습니다.</p>}
      </div>

      <div className="mt-5 flex items-center gap-3 border-t pt-4">
        {c.passedCount !== null && c.totalCombinations !== null && (
          <p className="text-sm">
            <b className="font-semibold tabular-nums">{c.passedCount.toLocaleString()}개</b>
            <span className="text-muted-foreground"> 조합이 모든 조건을 통과합니다 (전체 {c.totalCombinations.toLocaleString()}개)</span>
          </p>
        )}
        <Input value={count} onChange={(e) => setCount(e.target.value)} className="ml-auto h-9 w-16 text-center" aria-label="조합 수" />
        <Button size="sm" className="gap-1.5" onClick={() => void generate()} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
          조합 만들기
        </Button>
      </div>
      {error && <p className="mt-2 text-[13px] text-destructive">{error}</p>}
      {result && (
        <div className="mt-4 space-y-3 border-t pt-4">
          <div className="flex items-center gap-3">
            <p className="text-[13px] text-muted-foreground">
              켜 둔 조건을 통과한 {result.passedCount.toLocaleString()}개
              {result.passedCount < Number(count) ? '입니다. 더 필요하면 조건을 일부 꺼 주세요.' : ' 중에서 무작위로 골랐습니다.'}
            </p>
            {message && <p className="ml-auto text-[13px] text-emerald-300">{message}</p>}
            {result.combinations.length > 0 && (
              <Button size="sm" variant="outline" className={cn(!message && 'ml-auto')} onClick={() => void addToPrint()} disabled={checked.size === 0}>
                {checked.size}개 인쇄 목록에 추가
              </Button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {result.combinations.map((x, i) => (
              <label key={x.numbers.join('-')} className="flex cursor-pointer items-center gap-3 rounded-lg bg-muted/50 px-3 py-2">
                <Checkbox checked={checked.has(i)} onCheckedChange={() => setChecked((s) => flip(s, i))} />
                <BallRow nums={x.numbers} />
                <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                  합 {x.sum} · AC {x.ac} · 홀{x.oddEven.odd} 짝{x.oddEven.even}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}

/* ── 결과 ── */

function Result({ a, labelOf, nameOf }: { a: WinspotDeepAnalysis; labelOf: (id: string) => string; nameOf: (key: string) => string }) {
  const c = a.content;
  const [selected, setSelected] = useState<number | null>(c.agree[0]?.num ?? null);
  const maxEvidence = Math.max(1, ...c.agree.map((x) => x.evidence.length));
  const agree = c.agree.find((x) => x.num === selected);
  const conflict = c.conflict.find((x) => x.num === selected);

  return (
    <div className="space-y-4">
      {!a.verified && (
        <div className="rounded-lg bg-amber-400/10 px-4 py-3 text-[13px] text-amber-200">
          <b className="font-semibold">AI 가 쓴 내용 일부가 데이터와 맞지 않습니다.</b> 복기 기록에는 넣지 않았습니다.
          <ul className="mt-1 list-disc pl-4">
            {a.issues.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-2 items-start gap-4">
        <Panel title={`일치하는 번호 ${c.agree.length}개`} subtitle="근거가 강한 순">
          <div className="-mx-2 -mb-2">
            {c.agree.map((x) => (
              <button
                key={x.num}
                type="button"
                aria-pressed={selected === x.num}
                onClick={() => setSelected(x.num)}
                className={cn(
                  'flex w-full items-center gap-4 rounded-lg px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  selected === x.num ? 'bg-primary/20' : 'hover:bg-muted/60',
                )}
              >
                <Ball n={x.num} />
                <span className="flex gap-1" aria-hidden="true">
                  {Array.from({ length: maxEvidence }, (_, i) => (
                    <span key={i} className={cn('h-1.5 w-4 rounded-full', i < x.evidence.length ? 'bg-primary' : 'bg-muted')} />
                  ))}
                </span>
                <span className="ml-auto text-[13px] tabular-nums text-muted-foreground">근거 {x.evidence.length}개</span>
              </button>
            ))}
          </div>
        </Panel>

        <div className="sticky top-0 space-y-4">
          <section className="min-h-[168px] rounded-xl border bg-card p-5" aria-live="polite">
            {(agree || conflict) && selected !== null && (
              <>
                <div className="mb-3 flex items-center gap-3">
                  <Ball n={selected} size="lg" />
                  <h2 className="text-[15px] font-semibold">{agree ? `근거 ${agree.evidence.length}개가 일치` : '의견이 엇갈림'}</h2>
                </div>
                <p className="mb-3 select-text text-sm leading-relaxed">{(agree ?? conflict)?.reason}</p>
                <div className="flex flex-wrap gap-1.5">
                  {agree?.evidence.map((id) => <Chip key={id}>{labelOf(id)}</Chip>)}
                  {conflict?.support.map((id) => (
                    <Chip key={`s${id}`} tone="good">
                      찬성 {labelOf(id)}
                    </Chip>
                  ))}
                  {conflict?.oppose.map((id) => (
                    <Chip key={`o${id}`} tone="bad">
                      반대 {labelOf(id)}
                    </Chip>
                  ))}
                </div>
              </>
            )}
          </section>

          {c.conflict.length > 0 && (
            <Panel title={`엇갈리는 번호 ${c.conflict.length}개`} subtitle="조합에는 넣지 않습니다">
              <div className="flex flex-wrap gap-3">
                {c.conflict.map((x) => (
                  <button
                    key={x.num}
                    type="button"
                    aria-pressed={selected === x.num}
                    aria-label={`${x.num}번 근거 보기`}
                    onClick={() => setSelected(x.num)}
                    className={cn(
                      'rounded-full ring-offset-2 ring-offset-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      selected === x.num && 'ring-2 ring-primary',
                    )}
                  >
                    <Ball n={x.num} />
                  </button>
                ))}
              </div>
            </Panel>
          )}

          {c.notes.length > 0 && (
            <details className="group rounded-xl border bg-card px-5 py-4">
              <summary className="flex cursor-pointer list-none items-center text-[15px] font-semibold">
                카테고리별로 읽은 점
                <ChevronDown className="ml-auto h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <dl className="mt-3 space-y-2.5 text-[13px] leading-relaxed">
                {c.notes.map((n, i) => (
                  <div key={i} className="grid grid-cols-[84px_1fr] gap-3">
                    <dt className="font-medium">{nameOf(n.category)}</dt>
                    <dd className="select-text text-muted-foreground">{n.note}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
        </div>
      </div>

      <ComboMaker analysis={a} />
    </div>
  );
}

/* ── 화면 ── */

export function DeepAnalysisView() {
  const [data, setData] = useState<WinspotDeepResponse | null>(null);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);
  const [selected, setSelected] = useState<string[]>(loadSelection);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    const r = await ipc.winspotGet<WinspotDeepResponse>('/api/app/deep');
    if (r.ok) {
      setData(r.data);
      setError('');
    } else setError(r.error);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const running = !!data?.job.running;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(t);
  }, [running, load]);

  const change = (keys: string[]) => {
    setSelected(keys);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
  };

  const known = useMemo(() => new Set(data?.categories.map((c) => c.key) ?? []), [data]);
  const picked = selected.filter((k) => known.has(k));

  const start = async () => {
    setStarting(true);
    setError('');
    const r = await ipc.winspotStartDeep(null, picked);
    setStarting(false);
    if (r.ok) {
      setData(r.data);
      setOpen(false);
    } else setError(r.error);
  };

  if (!data) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
        {error ? (
          <>
            <span className="text-destructive">{error}</span>
            <Button size="sm" variant="outline" className="h-7" onClick={() => void load()}>
              다시 시도
            </Button>
          </>
        ) : (
          <Loader2 className="h-4 w-4 animate-spin" />
        )}
      </div>
    );
  }

  const labels = new Map(data.groups.map((x) => [x.id, x.label]));
  const names = new Map(data.categories.map((x) => [x.key, x.name]));
  const nameOf = (k: string) => names.get(k) ?? k;
  const a = data.analysis;
  const pickerOpen = open || !a;
  const locked = running || starting;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <header className="flex items-start gap-6 pb-1 pt-2">
        <div className="min-w-0 flex-1">
          <h2 className="select-text text-xl font-semibold leading-snug [text-wrap:balance]">
            {a ? a.content.headline : `${data.inning}회에서 볼 카테고리를 골라 주세요`}
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
            {a ? (
              <>
                <Chip tone={a.verified ? 'good' : 'warn'}>
                  {a.verified ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                  {a.verified ? '근거 대조 통과' : `근거 대조 실패 ${a.issues.length}건`}
                </Chip>
                <span title={a.categories.map(nameOf).join(', ')}>
                  카테고리 {a.categories.length}개로 {new Date(a.createdAt).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })}에 분석
                </span>
              </>
            ) : (
              <span>고정수 분석, 통계 A/B/C, 홀짝추세는 항상 함께 봅니다.</span>
            )}
          </div>
        </div>
        {a && (
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setOpen((o) => !o)} aria-expanded={pickerOpen}>
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            다시 분석
          </Button>
        )}
      </header>

      {(pickerOpen || running) && (
        <Panel>
          <CategoryPicker categories={data.categories} selected={picked} onChange={change} disabled={locked} />
          <div className="mt-4 flex items-center gap-3 border-t pt-4">
            <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
              {running && <Loader2 className="h-4 w-4 animate-spin" />}
              {running
                ? `${data.job.elapsedSec}초째 분석 중입니다. 몇 분 걸릴 수 있고, 다른 탭으로 가도 계속됩니다.`
                : !data.aiReady
                  ? 'WinSpot 서버에 AI 키가 설정되지 않았습니다.'
                  : picked.length === 0
                    ? '카테고리를 1개 이상 골라 주세요.'
                    : `주력 지표에 카테고리 ${picked.length}개를 더해 봅니다. AI 사용료가 조금 듭니다.`}
            </span>
            <Button size="sm" className="ml-auto" onClick={() => void start()} disabled={locked || picked.length === 0 || !data.aiReady}>
              분석 시작
            </Button>
          </div>
        </Panel>
      )}
      {(error || data.job.error) && <p className="text-[13px] text-destructive">{error || data.job.error}</p>}

      {a && <Result key={a.id} a={a} labelOf={(id) => labels.get(id) ?? id} nameOf={nameOf} />}

      <p className="text-xs text-muted-foreground">
        추첨은 매 회차 독립적입니다. 이 분석은 자료를 정리해 줄 뿐, 당첨 확률을 높이지는 않습니다.
      </p>
    </div>
  );
}
