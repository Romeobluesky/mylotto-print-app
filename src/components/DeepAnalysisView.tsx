import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Download, Loader2, Lock, RefreshCw, Trash2, Wand2 } from 'lucide-react';
import type { PositionRule, WinspotCategory, WinspotDeepAnalysis, WinspotDeepResponse, WinspotDeepResult, WinspotGenerateResult } from '@shared/index';
import { TitleIcon } from '@/components/title-icon';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { ipc } from '@/ipc/client';
import { cn, printListMessage } from '@/lib/utils';
import { notifyUsageChanged } from './UsageBadge';
import { Ball, BallRow, Cell, Chip, ChoiceButton, CountPicker, DataTable, MAX_COMBOS, MaxPairsPicker, POINT_INPUT_ERROR, POINT_SERVER_ERROR, ZONE_SERVER_ERROR, ZonePicker, Panel, PointPicker, RowHead, Traits, parseCount, pointIgnored, pointParams, useMaxPairs, usePointFilter, useZoneMax, withMaxPairs, zoneIgnored, zoneInputError, zoneParams } from './analysis/ui';

/**
 * 심층 분석
 * 볼 카테고리를 고르면 AI 가 주력 지표와 종합해 일치 번호 · 엇갈리는 번호 · 조합 조건을 정리한다.
 * 지난 회차도 그 직전까지의 데이터만으로 분석해 실제 추첨 결과와 비교할 수 있다(복습).
 * 분석은 서버에서 만들어 저장하므로, 창을 닫거나 탭을 옮겨도 이어진다.
 */

const STORAGE_KEY = 'winspot.deep.categories';
const DEFAULT_KEYS = ['carryover', 'consecutive', 'extinction', 'position', 'frequency', 'unseen', 'enddigit'];
const SIZE_KEY = 'winspot.deep.size';
const DEFAULT_SIZE = 15;
const PRESET_KEY = 'winspot.deep.presets';
const POLL_MS = 4000;

function loadKeys<T>(storageKey: string, fallback: T): string[] | T {
  try {
    const v = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as unknown;
    return Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string') : fallback;
  } catch {
    return fallback;
  }
}
const toggled = (keys: string[], key: string) => (keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]);

/* ── 카테고리 선택 ── */

/** 서버가 고른 카테고리와 상관없이 항상 넣는 주력 지표 */
const MAIN_INDICATORS = [
  { name: '고정수 분석', desc: '지표별 HOT/COOL. 볼 지표는 아래에서 고릅니다' },
  { name: '통계 A/B/C', desc: '출현이격의 평균과 표준편차로 나눈 그룹' },
  { name: '홀짝추세', desc: '자리별 홀짝 · 저고 흐름과 예측' },
];

function CategoryPicker({
  categories,
  selected,
  onChange,
  presets,
  selectedPresets,
  onPresetsChange,
  disabled,
}: {
  categories: WinspotCategory[];
  selected: string[];
  onChange: (keys: string[]) => void;
  presets: NonNullable<WinspotDeepResponse['presets']>;
  selectedPresets: string[];
  onPresetsChange: (keys: string[]) => void;
  disabled: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="mb-3 grid grid-cols-[96px_1fr] items-start gap-2 border-b pb-3">
        <span className="pt-1.5 text-[13px] font-medium">
          <TitleIcon name="hotcool" />
          주력 지표
        </span>
        <ul className="flex flex-wrap items-center gap-1.5">
          {MAIN_INDICATORS.map((m) => (
            <li
              key={m.name}
              title={m.desc}
              className="flex items-center gap-1.5 rounded-md border border-transparent bg-muted px-2.5 py-1 text-[13px] font-medium"
            >
              <Lock className="h-3 w-3 text-muted-foreground" aria-hidden />
              {m.name}
            </li>
          ))}
          <li className="ml-1 text-[13px] text-muted-foreground">항상 포함</li>
        </ul>
        {presets.length > 0 && (
          <>
            <span className="pt-1.5 text-[13px] text-muted-foreground">고정수 지표</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {presets.map((p) => (
                <ChoiceButton
                  key={p.key}
                  title={p.desc}
                  selected={selectedPresets.includes(p.key)}
                  disabled={disabled}
                  onClick={() => onPresetsChange(toggled(selectedPresets, p.key))}
                >
                  {p.name}
                </ChoiceButton>
              ))}
              {selectedPresets.length > 0 && (
                <span className="ml-1 text-[13px] text-muted-foreground">
                  {selectedPresets.length === 1
                    ? '이 지표의 HOT·COOL을 봅니다'
                    : `고른 ${selectedPresets.length}개 중 ${Math.ceil(selectedPresets.length / 2)}개 이상에서 잡힌 번호를 봅니다`}
                </span>
              )}
            </div>
          </>
        )}
      </div>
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
                  onClick={() => onChange(toggled(selected, c.key))}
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

/** 일치 번호를 몇 개까지 볼지 */
function SizePicker({ sizes, size, onChange, disabled }: { sizes: number[]; size: number; onChange: (n: number) => void; disabled: boolean }) {
  return (
    <div className="mt-3 grid grid-cols-[96px_1fr] items-start gap-2 border-t pt-3">
      <span className="pt-1.5 text-[13px] text-muted-foreground">일치 번호</span>
      <div className="flex flex-wrap items-center gap-1.5">
        {sizes.map((n) => (
          <ChoiceButton key={n} selected={n === size} disabled={disabled} onClick={() => onChange(n)}>
            {n}개
          </ChoiceButton>
        ))}
        <span className="ml-1 text-[13px] text-muted-foreground">많을수록 뒤쪽 번호는 근거가 약해집니다</span>
      </div>
    </div>
  );
}

/* ── 회차 선택 ── */

function RoundPicker({ data, onPick }: { data: WinspotDeepResponse; onPick: (inning: number) => void }) {
  const { inning, nextNo, minInning } = data;
  const past = inning < nextNo;
  const [text, setText] = useState('');
  useEffect(() => setText(past ? String(inning) : ''), [inning, past]);
  const typed = Number(text);
  const valid = Number.isInteger(typed) && typed >= minInning && typed < nextNo;
  const go = () => {
    if (valid && typed !== inning) onPick(typed);
  };

  return (
    <>
      {/* 스크롤해도 어느 회차를 보고 있는지 알 수 있게 위에 고정한다 */}
      <div className="sticky -top-5 z-20 bg-background pb-2 pt-2" data-round-bar>
        <div className="flex min-h-[52px] flex-wrap items-center gap-2 rounded-xl border bg-card px-4 py-2">
          <ChoiceButton selected={!past} onClick={() => onPick(nextNo)}>
            다음 회차 {nextNo}회
          </ChoiceButton>
          <ChoiceButton selected={past} onClick={() => !past && onPick(nextNo - 1)}>
            지난 회차 복습
          </ChoiceButton>
          {past && (
            <form
              className="ml-2 flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault();
                go();
              }}
            >
              <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0" aria-label="이전 회차" disabled={inning <= minInning} onClick={() => onPick(inning - 1)}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Input value={text} onChange={(e) => setText(e.target.value)} onBlur={go} className="h-8 w-20 text-center tabular-nums" inputMode="numeric" aria-label="복습할 회차" />
              <span className="text-[13px]">회</span>
              <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0" aria-label="다음 회차" disabled={inning >= nextNo - 1} onClick={() => onPick(inning + 1)}>
                <ChevronRight className="h-4 w-4" />
              </Button>
              {!valid && (
                <span className="ml-1 text-[13px] text-destructive">
                  {minInning}~{nextNo - 1}회 사이로 입력해 주세요.
                </span>
              )}
            </form>
          )}
          <p className="ml-auto flex items-center gap-2.5 text-[13px]" aria-live="polite">
            {data.result && (
              <span className="tabular-nums text-muted-foreground">
                {data.result.agree.size}개 중 {data.result.agree.hits.length}개 적중
              </span>
            )}
            <span className={cn('rounded-md px-2.5 py-1 text-[15px] font-semibold tabular-nums', past ? 'bg-amber-400/15 text-amber-200' : 'bg-primary/20')}>
              {inning}회 {past ? '복습 중' : '분석'}
            </span>
          </p>
        </div>
      </div>
      {past && data.history.length > 0 && (
        <div className="flex items-start gap-3 px-1">
          <span className="shrink-0 pt-1 text-[13px] text-muted-foreground">분석한 회차</span>
          <div className="flex flex-wrap gap-1.5">
            {data.history.map((h) => (
              <ChoiceButton
                key={h.inning}
                selected={h.inning === inning}
                title={`일치하는 번호 ${h.size}개 중 ${h.hits}개 적중 (무작위 기대 ${h.expected}개)${h.practice ? '' : ' · 추첨 전에 한 분석'}`}
                onClick={() => onPick(h.inning)}
              >
                {h.inning}회 <span className="tabular-nums">{h.hits}/{h.size}</span>
              </ChoiceButton>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

/* ── 추첨 결과와 비교 ── */

const PLACES = {
  agree: { label: '일치', tone: 'good' },
  conflict: { label: '엇갈림', tone: 'warn' },
  none: { label: '안 고름', tone: 'neutral' },
} as const;

function ResultCompare({ r, labelOf }: { r: WinspotDeepResult; labelOf: (id: string) => string }) {
  const diff = Math.round((r.agree.hits.length - r.agree.expected) * 100) / 100;
  const checks = r.conditions.length + r.positions.length;
  const passed = [...r.conditions, ...r.positions].filter((c) => c.passed).length;
  return (
    <Panel icon="compare" title="추첨 결과와 비교" subtitle={r.draw.date ?? undefined}>
      <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
        <div className="flex items-center gap-1.5">
          {r.draw.numbers.map((n) => (
            <Ball key={n} n={n} size="lg" />
          ))}
        </div>
        <p className="text-sm">
          일치하는 번호 {r.agree.size}개 중 <b className="text-lg font-semibold tabular-nums">{r.agree.hits.length}개</b> 적중
          <span className="ml-2 text-[13px] text-muted-foreground">
            무작위 기대 {r.agree.expected}개보다 {diff === 0 ? '차이 없음' : `${Math.abs(diff)}개 ${diff > 0 ? '많음' : '적음'}`}
          </span>
        </p>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-8 border-t pt-4">
        <div>
          <h3 className="mb-2.5 text-sm font-semibold">
            <TitleIcon name="look" />
            당첨번호를 어떻게 봤나
          </h3>
          <ul className="space-y-2.5">
            {r.winners.map((w) => (
              <li key={w.num} className="flex items-start gap-3">
                <Ball n={w.num} />
                <Chip tone={PLACES[w.place].tone} className="mt-1.5 w-14 justify-center">
                  {PLACES[w.place].label}
                </Chip>
                <span className="pt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                  {w.signals.length ? w.signals.map(labelOf).join(', ') : '가리킨 지표 없음'}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="mb-2.5 text-sm font-semibold">
            <TitleIcon name="rule" />
            조건을 지켰나
            {checks > 0 && <span className="ml-2 text-[13px] font-normal text-muted-foreground">{checks}개 중 {passed}개 만족</span>}
          </h3>
          {checks === 0 ? (
            <p className="text-[13px] text-muted-foreground">이 분석에는 조건이 없었습니다.</p>
          ) : (
            <ul className="space-y-1.5 text-[13px]">
              {r.conditions.map((c) => (
                <li key={c.kind} className="flex items-center gap-3">
                  <span className="w-44">
                    {c.label} {c.min === c.max ? c.min : `${c.min}~${c.max}`}
                  </span>
                  <span className="w-24 tabular-nums text-muted-foreground">실제 {c.value}</span>
                  <Chip tone={c.passed ? 'good' : 'bad'}>{c.passed ? '만족' : '벗어남'}</Chip>
                </li>
              ))}
              {r.positions.map((c) => (
                <li key={`p${c.position}`} className="flex items-center gap-3">
                  <span className="flex w-44 items-center gap-1.5">
                    {c.position}자리 <Traits value={c.rule} />
                  </span>
                  <span className="w-24 tabular-nums text-muted-foreground">실제 {c.num}번</span>
                  <Chip tone={c.passed ? 'good' : 'bad'}>{c.passed ? '만족' : '벗어남'}</Chip>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <details className="group mt-5 border-t pt-4">
        <summary className="flex cursor-pointer list-none items-center text-sm font-semibold">
          <TitleIcon name="checklist" />
          지표별 적중
          <ChevronDown className="ml-auto h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-3 grid grid-cols-2 gap-x-8 gap-y-1.5 text-[13px]">
          {r.signals.map((g) => (
            <div key={g.id} className="flex items-center gap-3">
              <span className="w-40">{labelOf(g.id)}</span>
              <span className="tabular-nums">
                {g.size}개 중 <b className="font-semibold">{g.hits}개</b>
              </span>
              <span className="ml-auto tabular-nums text-muted-foreground">기대 {g.expected}</span>
            </div>
          ))}
        </div>
      </details>
      <p className="mt-4 text-xs text-muted-foreground">한 회차의 차이는 대부분 우연입니다. 여러 회차를 복습해 보고 판단하세요.</p>
    </Panel>
  );
}

/* ── 조합 만들기 ── */

/** draw 가 있으면 복습: 만든 조합을 당첨번호와 비교만 하고 인쇄 목록에는 넣지 않는다 */
function ComboMaker({
  analysis,
  draw,
  numbers,
  opposite = false,
}: {
  analysis: WinspotDeepAnalysis;
  draw: WinspotDeepResult['draw'] | null;
  numbers: number[];
  /** 근거가 적은 번호로 만든다. 조건은 같은 것을 쓴다 */
  opposite?: boolean;
}) {
  const c = analysis.content;
  const pool = [...numbers].sort((a, b) => a - b);
  const [off, setOff] = useState<Set<string>>(new Set());
  const [useRules, setUseRules] = useState(true);
  const [count, setCount] = useState('10');
  const [point, setPoint] = usePointFilter();
  const [maxPairs, setMaxPairs] = useMaxPairs();
  const [zones, setZones] = useZoneMax();
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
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
    const n = parseCount(count);
    if (n === null) return setError(`조합 수는 1~${MAX_COMBOS} 사이로 입력해 주세요.`);
    const range = pointParams(point);
    if (!range) return setError(POINT_INPUT_ERROR);
    const zoneError = zoneInputError(zones, pool);
    if (zoneError) return setError(zoneError);
    const conditions = withMaxPairs(
      c.conditions.filter((x) => !off.has(x.kind)).map(({ kind, min, max }) => ({ kind, min, max })),
      maxPairs,
    );
    if (!conditions) return setError('위의 연번 조건과 아래 연속번호 조건이 서로 맞지 않습니다. 둘 중 하나를 바꿔 주세요.');
    setBusy(true);
    const r = await ipc.winspotGenerate({
      inning: analysis.inning,
      pool,
      count: n,
      positionRules: useRules && hasRules ? (c.position_rules as PositionRule[]) : undefined,
      conditions,
      ...range,
      ...zoneParams(zones),
    });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    if (pointIgnored(point, r.data.combinations)) return setError(POINT_SERVER_ERROR);
    if (zoneIgnored(zones, r.data.combinations)) return setError(ZONE_SERVER_ERROR);
    setResult(r.data);
    setChecked(new Set(r.data.combinations.map((_, i) => i)));
  };

  const clearResult = () => {
    setResult(null);
    setChecked(new Set());
    setMessage('');
    setError('');
  };

  const checkedCombos = () => (result?.combinations ?? []).filter((_, i) => checked.has(i)).map((x) => x.numbers);

  /** winspot.kr 예상번호리스트에 올릴 수 있는 txt 로 저장 */
  const saveToFile = async () => {
    const combos = checkedCombos();
    if (combos.length === 0) return;
    setMessage('');
    setError('');
    setSaving(true);
    const r = await ipc.saveCombinations(combos, `${analysis.inning}회_심층분석_${opposite ? '반대로_' : ''}조합_${combos.length}개.txt`);
    setSaving(false);
    if (r.status === 'saved') setMessage(`${combos.length}개 조합을 ${r.fileName} 파일로 저장했습니다.`);
    else if (r.status === 'error') setError(r.error);
  };

  const addToPrint = async () => {
    const combos = checkedCombos();
    if (combos.length === 0) return;
    const added = await ipc.addToPrintList(combos);
    const rec = await ipc.winspotRecordPicks({ inning: analysis.inning, label: opposite ? '심층 분석 (반대로)' : '심층 분석', pool, combos });
    setMessage(printListMessage(combos.length, added));
    setError(rec.ok ? '' : `복기 기록은 저장하지 못했습니다: ${rec.error}`);
  };

  const hitsOf = (nums: number[]) => nums.filter((n) => draw?.numbers.includes(n)).length;

  return (
    <Panel icon="combo" title={`${opposite ? '반대로 ' : ''}${draw ? '조합 만들어 비교하기' : '조합 만들기'}`} subtitle={`${opposite ? `근거가 적은 번호 ${pool.length}개로 만듭니다. ` : ''}쓰지 않을 조건은 끄세요`}>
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

      <div className="mt-4 flex items-center gap-3 border-t pt-4">
        <span className="w-16 text-sm font-medium">점수</span>
        <PointPicker value={point} onChange={setPoint} />
        <span className="text-[13px] text-muted-foreground">winspot.kr 당첨번호리스트의 점수. 1·2·3·4·5처럼 몰린 조합은 대부분 점수가 낮습니다</span>
      </div>
      <div className="mt-2.5 flex items-center gap-3">
        <span className="w-16 text-sm font-medium">연속번호</span>
        <MaxPairsPicker value={maxPairs} onChange={setMaxPairs} />
        <span className="text-[13px] text-muted-foreground">이어진 번호 쌍의 개수. 1·2·3은 2쌍, 1·2·3·4·5는 4쌍입니다</span>
      </div>
      <div className="mt-2.5 flex items-center gap-3">
        <span className="w-16 text-sm font-medium">번호대</span>
        <ZonePicker value={zones} onChange={setZones} />
        <span className="text-[13px] text-muted-foreground">한 조합에 넣을 개수. 1~2면 1개나 2개가 꼭 들어가고, 0이면 넣지 않습니다</span>
      </div>

      <div className="mt-4 flex items-center gap-3 border-t pt-4">
        {!opposite && c.passedCount !== null && c.totalCombinations !== null && (
          <p className="text-sm">
            <b className="font-semibold tabular-nums">{c.passedCount.toLocaleString()}개</b>
            <span className="text-muted-foreground"> 조합이 위 AI 조건을 모두 통과합니다 (점수·연속번호·번호대 제외, 전체 {c.totalCombinations.toLocaleString()}개)</span>
          </p>
        )}
        <CountPicker value={count} onChange={setCount} className="ml-auto" />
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
            <div className={cn('flex shrink-0 gap-2', !message && 'ml-auto')}>
              {!draw && result.combinations.length > 0 && (
                <>
                <Button size="sm" variant="outline" onClick={() => void addToPrint()} disabled={checked.size === 0}>
                  {checked.size}개 인쇄 목록에 추가
                </Button>
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => void saveToFile()} disabled={checked.size === 0 || saving}>
                  <Download className="h-3.5 w-3.5" />
                  파일 저장
                </Button>
                </>
              )}
              <Button size="sm" variant="outline" className="gap-1.5" onClick={clearResult}>
                <Trash2 className="h-3.5 w-3.5" />
                조합 지우기
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {draw &&
              [...result.combinations]
                .sort((x, y) => hitsOf(y.numbers) - hitsOf(x.numbers))
                .map((x) => (
                  <div key={x.numbers.join('-')} className="flex items-center gap-3 rounded-lg bg-muted/50 px-3 py-2">
                    <div className="flex gap-2">
                      {x.numbers.map((n) => (
                        <Ball key={n} n={n} size="sm" state={draw.numbers.includes(n) ? 'hit' : 'miss'} />
                      ))}
                    </div>
                    {x.point !== undefined && <span className="ml-auto text-xs tabular-nums text-muted-foreground">{x.point}점</span>}
                    <span className={cn('text-[13px] tabular-nums', x.point === undefined && 'ml-auto', hitsOf(x.numbers) >= 3 ? 'font-semibold' : 'text-muted-foreground')}>
                      {hitsOf(x.numbers)}개 적중
                    </span>
                  </div>
                ))}
            {!draw && result.combinations.map((x, i) => (
              <label key={x.numbers.join('-')} className="flex cursor-pointer items-center gap-3 rounded-lg bg-muted/50 px-3 py-2">
                <Checkbox checked={checked.has(i)} onCheckedChange={() => setChecked((s) => flip(s, i))} />
                <BallRow nums={x.numbers} />
                <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                  {x.point !== undefined && `${x.point}점 · `}합 {x.sum} · AC {x.ac} · 홀{x.oddEven.odd} 짝{x.oddEven.even}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
    </Panel>
  );
}

/* ── 일치 번호 정렬 ── */

const SORT_KEY = 'winspot.deep.sort';
const SORTS = [
  { key: 'ai', label: 'AI 순서', title: 'AI가 근거가 강하다고 본 순서', desc: false },
  { key: 'evidence', label: '근거 개수', title: '한 번 더 누르면 순서가 반대로 바뀝니다', desc: true },
  { key: 'num', label: '번호', title: '한 번 더 누르면 순서가 반대로 바뀝니다', desc: false },
] as const;
/** AI 가 매긴 순서가 없는 반대로 보기의 첫 버튼 */
const OPPOSITE_SORT = { label: '기본 순서', title: '근거가 적은 순서. 같으면 최근 100회 출현이 적은 번호가 앞입니다' };
interface Sort {
  key: (typeof SORTS)[number]['key'];
  desc: boolean;
}

function loadSort(): Sort {
  const [key, dir] = (localStorage.getItem(SORT_KEY) ?? '').split(':');
  const found = SORTS.find((x) => x.key === key);
  return found ? { key: found.key, desc: dir === 'desc' } : { key: 'ai', desc: false };
}

/** 값이 같으면 AI 순서를 지킨다 */
function sortAgree(list: WinspotDeepAnalysis['content']['agree'], { key, desc }: Sort) {
  if (key === 'ai') return list;
  const value = (x: (typeof list)[number]) => (key === 'num' ? x.num : x.evidence.length);
  return [...list].sort((a, b) => (desc ? value(b) - value(a) : value(a) - value(b)));
}

function SortButtons({ sort, onChange, opposite }: { sort: Sort; onChange: (s: Sort) => void; opposite: boolean }) {
  return (
    <div className="flex gap-1.5" role="group" aria-label="번호 정렬">
      {SORTS.map((s) => {
        const on = sort.key === s.key;
        const { label, title } = opposite && s.key === 'ai' ? OPPOSITE_SORT : s;
        const Arrow = sort.desc ? ArrowDown : ArrowUp;
        return (
          <ChoiceButton
            key={s.key}
            title={title}
            selected={on}
            className="flex items-center gap-1"
            onClick={() => onChange({ key: s.key, desc: on && s.key !== 'ai' ? !sort.desc : s.desc })}
          >
            {label}
            {on && s.key !== 'ai' && <Arrow className="h-3 w-3" aria-label={sort.desc ? '내림차순' : '오름차순'} />}
          </ChoiceButton>
        );
      })}
    </div>
  );
}

/* ── 결과 ── */

function Result({ a, result, opposite, labelOf, nameOf }: { a: WinspotDeepAnalysis; result: WinspotDeepResult | null; opposite: { num: number; evidence: string[] }[]; labelOf: (id: string) => string; nameOf: (key: string) => string }) {
  const c = a.content;
  const [selected, setSelected] = useState<number | null>(c.agree[0]?.num ?? null);
  const [sort, setSort] = useState<Sort>(loadSort);
  const changeSort = (next: Sort) => {
    setSort(next);
    localStorage.setItem(SORT_KEY, `${next.key}:${next.desc ? 'desc' : 'asc'}`);
  };
  /** 반대로: AI 가 고르지 않은 번호 중 근거가 적은 번호를 본다 */
  const [flipped, setFlipped] = useState(false);
  const list = flipped ? opposite.map((x) => ({ ...x, reason: '' })) : c.agree;
  const changeView = (next: boolean) => {
    setFlipped(next);
    setSelected((next ? opposite : c.agree)[0]?.num ?? null);
  };
  // 두 보기의 막대 길이를 비교할 수 있게 같은 눈금을 쓴다
  const maxEvidence = Math.max(1, ...[...c.agree, ...opposite].map((x) => x.evidence.length));
  const agree = list.find((x) => x.num === selected);
  const conflict = c.conflict.find((x) => x.num === selected);
  const draw = result?.draw ?? null;
  const stateOf = (n: number) => (!draw ? 'plain' : draw.numbers.includes(n) ? 'hit' : 'miss');

  return (
    <div className="space-y-4">
      {!a.verified && (
        <div className="rounded-lg bg-amber-400/10 px-4 py-3 text-[13px] text-amber-200">
          <b className="font-semibold">AI 가 쓴 내용 일부가 데이터와 맞지 않습니다.</b> {!c.practice && '복기 기록에는 넣지 않았습니다.'}
          <ul className="mt-1 list-disc pl-4">
            {a.issues.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
      )}

      {result && <ResultCompare r={result} labelOf={labelOf} />}

      <div className="grid grid-cols-2 items-start gap-4">
        <Panel
          icon={flipped ? 'conflict' : 'agree'}
          title={`${flipped ? '근거가 적은' : '일치하는'} 번호 ${list.length}개`}
          right={<SortButtons sort={sort} onChange={changeSort} opposite={flipped} />}
        >
          {opposite.length > 0 && (
            <div className="mb-3 flex items-center gap-1.5" role="group" aria-label="번호 보기">
              <ChoiceButton selected={!flipped} onClick={() => changeView(false)}>
                일치
              </ChoiceButton>
              <ChoiceButton selected={flipped} onClick={() => changeView(true)}>
                반대로
              </ChoiceButton>
              <span className="ml-1.5 text-[13px] text-muted-foreground">
                {!flipped
                  ? '지표 여러 개가 함께 가리킨 번호'
                  : draw
                    ? `${list.filter((x) => draw.numbers.includes(x.num)).length}개 적중 (무작위 기대 ${Math.round(((list.length * 6) / 45) * 100) / 100}개)`
                    : 'AI가 고르지 않은, 가리킨 지표가 적은 번호'}
              </span>
            </div>
          )}
          {!!c.size && list.length < c.size && (
            <p className="mb-2 text-[13px] text-muted-foreground">조건에 맞는 번호가 고른 {c.size}개보다 적습니다</p>
          )}
          <div className="-mx-2 -mb-2">
            {sortAgree(list, sort).map((x) => (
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
                <Ball n={x.num} state={stateOf(x.num)} />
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

        {/* 읽은 점은 왼쪽 카드 하단까지 채우고, 넘는 만큼은 표 안에서 스크롤한다 */}
        <div className={cn('sticky top-16 flex flex-col gap-4', c.notes.length > 0 && 'self-stretch')}>
          <section className="min-h-[168px] shrink-0 rounded-xl border bg-card p-5" aria-live="polite">
            {(agree || conflict) && selected !== null && (
              <>
                <div className="mb-3 flex items-center gap-3">
                  <Ball n={selected} size="lg" />
                  <h2 className="text-[15px] font-semibold">
                    <TitleIcon name={agree ? 'evidence' : 'conflict'} />
                    {!agree ? '의견이 엇갈림' : flipped ? `근거 ${agree.evidence.length}개뿐` : `근거 ${agree.evidence.length}개가 일치`}
                  </h2>
                </div>
                <p className="mb-3 select-text text-sm leading-relaxed">
                  {agree && flipped ? '가리킨 지표가 적어 AI가 고르지 않은 번호입니다.' : (agree ?? conflict)?.reason}
                </p>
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
            <Panel className="shrink-0" icon="conflict" title={`엇갈리는 번호 ${c.conflict.length}개`} subtitle="조합에는 넣지 않습니다">
              <div className="flex flex-wrap gap-3">
                {[...c.conflict].sort((p, q) => p.num - q.num).map((x) => (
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
                    <Ball n={x.num} state={stateOf(x.num)} />
                  </button>
                ))}
              </div>
            </Panel>
          )}

          {c.notes.length > 0 && (
            <section className="flex min-h-[140px] flex-[1_1_0px] flex-col rounded-xl border bg-card p-5">
              <h2 className="mb-3 shrink-0 text-[15px] font-semibold">
                <TitleIcon name="notes" />
                카테고리별로 읽은 점
              </h2>
              <DataTable
                head={['카테고리', '읽은 점']}
                className="min-h-0 overflow-y-auto [&_thead]:sticky [&_thead]:top-0 [&_thead]:bg-card"
              >
                {c.notes.map((n, i) => (
                  <tr key={i}>
                    <RowHead>{nameOf(n.category)}</RowHead>
                    <Cell left className="select-text leading-relaxed text-muted-foreground">
                      {n.note}
                    </Cell>
                  </tr>
                ))}
              </DataTable>
            </section>
          )}
        </div>
      </div>

      {/* 보기를 오가도 만들어 둔 조합이 남게 둘 다 그려 두고 하나만 보인다 */}
      <div hidden={flipped}>
        <ComboMaker analysis={a} draw={draw} numbers={c.agree.map((x) => x.num)} />
      </div>
      {opposite.length > 0 && (
        <div hidden={!flipped}>
          <ComboMaker analysis={a} draw={draw} numbers={opposite.map((x) => x.num)} opposite />
        </div>
      )}
    </div>
  );
}

/* ── 화면 ── */

export function DeepAnalysisView() {
  const [data, setData] = useState<WinspotDeepResponse | null>(null);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);
  const [selected, setSelected] = useState<string[]>(() => loadKeys(STORAGE_KEY, DEFAULT_KEYS));
  const [size, setSize] = useState(() => Number(localStorage.getItem(SIZE_KEY)) || DEFAULT_SIZE);
  const [open, setOpen] = useState(false);

  /** 보고 있는 회차. null = 다음 회차 */
  const [inning, setInning] = useState<number | null>(null);
  const current = useRef<number | null>(null);

  const load = useCallback(async () => {
    const want = current.current;
    const r = await ipc.winspotGet<WinspotDeepResponse>(`/api/app/deep${want === null ? '' : `?inning=${want}`}`);
    if (want !== current.current) return; // 그사이 다른 회차로 옮겼으면 버린다
    if (r.ok) {
      setData(r.data);
      setError('');
    } else setError(r.error);
  }, []);

  useEffect(() => {
    void load();
  }, [load, inning]);

  const pick = (n: number) => {
    const next = data && n >= data.nextNo ? null : n;
    current.current = next;
    setInning(next);
    setOpen(false);
  };

  const running = !!data?.job.running;
  const other = data?.job.otherInning ?? null;
  // 분석이 끝나면 상단 비용 표시를 새로 고친다
  const busy = running || other !== null;
  useEffect(() => {
    if (busy) return notifyUsageChanged;
  }, [busy]);
  useEffect(() => {
    if (!running && other === null) return;
    const t = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(t);
  }, [running, other, load]);

  const change = (keys: string[]) => {
    setSelected(keys);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(keys));
  };

  const changeSize = (n: number) => {
    setSize(n);
    localStorage.setItem(SIZE_KEY, String(n));
  };
  const sizes = data?.sizes ?? [];
  const pickedSize = sizes.includes(size) ? size : sizes[0];

  /** 고정수 지표. null = 아직 고른 적 없음(전체) */
  const [presetKeys, setPresetKeys] = useState<string[] | null>(() => loadKeys(PRESET_KEY, null));
  const changePresets = (keys: string[]) => {
    setPresetKeys(keys);
    localStorage.setItem(PRESET_KEY, JSON.stringify(keys));
  };
  const presets = data?.presets ?? [];
  const pickedPresets = presets.filter((p) => !presetKeys || presetKeys.includes(p.key)).map((p) => p.key);
  const noPreset = presets.length > 0 && pickedPresets.length === 0;

  const known = useMemo(() => new Set(data?.categories.map((c) => c.key) ?? []), [data]);
  const picked = selected.filter((k) => known.has(k));

  const start = async () => {
    setStarting(true);
    setError('');
    const r = await ipc.winspotStartDeep(inning, picked, pickedSize, presets.length > 0 ? pickedPresets : undefined);
    setStarting(false);
    if (inning !== current.current) return;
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
  const presetName = (k: string) => presets.find((p) => p.key === k)?.name.replace(/ 중심$|\(.*\)$/, '') ?? k;
  const a = data.analysis;
  const pickerOpen = open || !a;
  const locked = running || starting || other !== null;
  const past = data.inning < data.nextNo;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <RoundPicker data={data} onPick={pick} />
      <header className="flex items-start gap-6 pb-1 pt-2">
        <div className="min-w-0 flex-1">
          <h2 className="select-text text-xl font-semibold leading-snug [text-wrap:balance]">
            <TitleIcon name="headline" />
            {a ? a.content.headline : past ? `${data.inning}회를 추첨 전으로 돌아가 분석해 봅니다` : `${data.inning}회에서 볼 카테고리를 골라 주세요`}
          </h2>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
            {a ? (
              <>
                <Chip tone={a.verified ? 'good' : 'warn'}>
                  {a.verified ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                  {a.verified ? '근거 대조 통과' : `근거 대조 실패 ${a.issues.length}건`}
                </Chip>
                {past && <Chip>{a.content.practice ? '복습 분석' : '추첨 전에 한 분석'}</Chip>}
                <span title={a.categories.map(nameOf).join(', ')}>
                  주력 지표
                  {a.content.presets && a.content.presets.length < presets.length && `(고정수 ${a.content.presets.map(presetName).join(', ')})`} + 카테고리{' '}
                  {a.categories.length}개로 {new Date(a.createdAt).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })}에 분석
                </span>
              </>
            ) : (
              <span>
                {past
                  ? `${data.inning - 1}회까지의 데이터만 씁니다. 당첨번호는 분석이 끝난 뒤 비교와 함께 보여 줍니다.`
                  : '주력 지표 3개에 더해서 볼 카테고리를 고릅니다.'}
              </span>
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
          <CategoryPicker
            categories={data.categories}
            selected={picked}
            onChange={change}
            presets={presets}
            selectedPresets={pickedPresets}
            onPresetsChange={changePresets}
            disabled={locked}
          />
          {pickedSize !== undefined && <SizePicker sizes={sizes} size={pickedSize} onChange={changeSize} disabled={locked} />}
          <div className="mt-4 flex items-center gap-3 border-t pt-4">
            <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
              {running && <Loader2 className="h-4 w-4 animate-spin" />}
              {running
                ? `${data.job.elapsedSec}초째 분석 중입니다. 몇 분 걸릴 수 있고, 다른 탭으로 가도 계속됩니다.`
                : other !== null
                  ? `${other}회를 분석하고 있습니다. 끝나면 시작할 수 있습니다.`
                  : !data.aiReady
                  ? 'WinSpot 서버에 AI 키가 설정되지 않았습니다.'
                  : noPreset
                    ? '고정수 지표를 1개 이상 골라 주세요.'
                  : picked.length === 0
                    ? '카테고리를 1개 이상 골라 주세요.'
                    : `주력 지표에 카테고리 ${picked.length}개를 더해 봅니다. AI 사용료가 조금 듭니다.`}
            </span>
            <Button size="sm" className="ml-auto" onClick={() => void start()} disabled={locked || picked.length === 0 || noPreset || !data.aiReady}>
              분석 시작
            </Button>
          </div>
        </Panel>
      )}
      {(error || data.job.error) && <p className="text-[13px] text-destructive">{error || data.job.error}</p>}

      {a && <Result key={a.id} a={a} result={data.result} opposite={data.opposite ?? []} labelOf={(id) => labels.get(id) ?? id} nameOf={nameOf} />}

      <p className="text-xs text-muted-foreground">
        추첨은 매 회차 독립적입니다. 이 분석은 자료를 정리해 줄 뿐, 당첨 확률을 높이지는 않습니다.
      </p>
    </div>
  );
}
