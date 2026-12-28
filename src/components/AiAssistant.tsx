import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ClipboardCopy, Copy, Loader2, MessageSquarePlus, Send, Sparkles, Square, Wand2 } from 'lucide-react';
import type {
  PositionRule,
  WinspotAiEvent,
  WinspotAiUsage,
  WinspotConversationDetail,
  WinspotConversationList,
  WinspotConversationSummary,
  WinspotGenerateResult,
  WinspotHotCool,
  WinspotOddEven,
  WinspotProposedNumbers,
  WinspotSpecial,
  WinspotUsage,
} from '@shared/index';
import { TitleIcon } from '@/components/title-icon';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { ipc } from '@/ipc/client';
import { cn, printListMessage } from '@/lib/utils';
import { ConversationSidebar } from './ConversationSidebar';
import { ScrollRing } from './ScrollRing';
import { notifyUsageChanged } from './UsageBadge';
import { FOCUS_CLASS, useNumberFocus } from './analysis/number-focus';
import { Ball, Cell, Chip, ChoiceButton, CountPicker, HelpTip, MAX_COMBOS, MaxPairsPicker, POINT_INPUT_ERROR, POINT_SERVER_ERROR, ZONE_SERVER_ERROR, ZonePicker, PointPicker, RowHead, Traits, ballClass, parseCount, pointIgnored, pointParams, useMaxPairs, usePointFilter, useZoneMax, withMaxPairs, zoneIgnored, zoneInputError, zoneParams } from './analysis/ui';

/**
 * AI 분석 비서 화면 (2단계)
 * 왼쪽: 지난 대화 목록(접을 수 있음) / 가운데: 대화 / 오른쪽: 유력수 번호판 → 조합 생성 → 인쇄 목록에 추가
 */

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  tools: string[];
  error?: string;
  usage?: WinspotAiUsage;
  pending?: boolean;
}

type CellState = 'none' | 'pool' | 'fixed';
type RuleMode = 'off' | 'oddeven' | 'lowhigh' | 'full';

const QUICK_PROMPTS = [
  '이번 회차 주력 지표 브리핑해줘',
  '유력수 15개 알려줘',
  '번호판의 유력수로 10조합 만들어줘',
];

/** 대화 목록을 접어 두었는지 (이 PC 에 기억) */
const SIDEBAR_KEY = 'ai.sidebar';

const uid = () => `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

/* 아주 단순한 마크다운: **굵게**, 줄머리 '- ' 목록 */
function RichText({ text }: { text: string }) {
  return (
    <div className="space-y-1 whitespace-pre-wrap break-words text-sm leading-relaxed">
      {text.split('\n').map((line, i) => {
        const bullet = /^\s*[-•]\s+/.test(line);
        const body = line.replace(/^\s*[-•]\s+/, '');
        const parts = body.split(/(\*\*[^*]+\*\*)/g).map((p, j) =>
          p.startsWith('**') && p.endsWith('**') ? <b key={j}>{p.slice(2, -2)}</b> : <span key={j}>{p}</span>,
        );
        if (line.trim() === '') return <div key={i} className="h-1" />;
        return bullet ? (
          <div key={i} className="flex gap-1.5 pl-1">
            <span className="text-muted-foreground">•</span>
            <span>{parts}</span>
          </div>
        ) : (
          <div key={i}>{parts}</div>
        );
      })}
    </div>
  );
}

function rulesFor(mode: RuleMode, oddeven: WinspotOddEven | null): PositionRule[] | undefined {
  if (mode === 'off' || !oddeven) return undefined;
  return oddeven.positions.map(({ prediction }) => {
    if (mode === 'full') return prediction.pattern as PositionRule;
    return mode === 'lowhigh' ? prediction.lowHigh : prediction.oddEven;
  });
}

/** 자리별 예측 한 줄. 지금 조건으로 쓰지 않는 줄은 흐리게 보여 준다 */
function PatternRow({ label, values, applied }: { label: string; values: string[]; applied: boolean }) {
  return (
    <tr className={cn(!applied && 'opacity-40')}>
      <RowHead className="py-1">
        {label}
      </RowHead>
      {values.map((v, i) => (
        <Cell key={i} className="px-1 py-1">
          <div className="flex justify-center">
            <Traits value={v} />
          </div>
        </Cell>
      ))}
    </tr>
  );
}

/* ── 통계지표로 번호판 채우기 (AI 없이, 브리핑 데이터로 바로 계산) ── */

type PickSource = { kind: 'preset'; key: string } | { kind: 'special'; group: 'a' | 'b' | 'c' };

interface Picked {
  numbers: number[];
  reasons: { num: number; reason: string }[];
}

function pickByIndicator(
  src: PickSource,
  hotN: number,
  coolN: number,
  hotcool: WinspotHotCool | null,
  special: WinspotSpecial | null,
): Picked {
  if (src.kind === 'special') {
    const nums = special?.[src.group] ?? [];
    const label = { a: 'A · WARM', b: 'B · HOT', c: 'C · COOL' }[src.group];
    return { numbers: nums, reasons: nums.map((n) => ({ num: n, reason: `통계 ${label}` })) };
  }
  if (!hotcool) return { numbers: [], reasons: [] };
  const name = hotcool.presets.find((p) => p.key === src.key)?.name ?? src.key;
  const score = (n: number) => hotcool.numbers.find((x) => x.num === n)?.scores[src.key] ?? 0;
  const fmt = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(4)}`;
  const hot = [...(hotcool.hot[src.key] ?? [])].sort((a, b) => score(b) - score(a));
  const cool = [...(hotcool.cool[src.key] ?? [])].sort((a, b) => score(a) - score(b));
  const reasons = [
    ...hot.slice(0, hotN).map((n, i) => ({ num: n, reason: `${name} HOT ${i + 1}위 (${fmt(score(n))})` })),
    ...cool.slice(0, coolN).map((n, i) => ({ num: n, reason: `${name} COOL ${i + 1}위 (${fmt(score(n))})` })),
  ];
  return { numbers: reasons.map((r) => r.num).sort((a, b) => a - b), reasons };
}

function IndicatorPicker({
  hotcool,
  special,
  onPick,
}: {
  hotcool: WinspotHotCool | null;
  special: WinspotSpecial | null;
  onPick: (p: Picked, label: string) => void;
}) {
  const [source, setSource] = useState(''); // '' = 선택 안 함
  const [hotN, setHotN] = useState('3');
  const [coolN, setCoolN] = useState('3');
  const isPreset = source.startsWith('preset:');

  const options: { value: string; label: string }[] = [
    ...(hotcool?.presets ?? []).map((p) => ({ value: `preset:${p.key}`, label: `고정수 · ${p.name}` })),
    ...(special
      ? [
          { value: 'special:a', label: `통계 A · WARM (${special.a.length})` },
          { value: 'special:b', label: `통계 B · HOT (${special.b.length})` },
          { value: 'special:c', label: `통계 C · COOL (${special.c.length})` },
        ]
      : []),
  ];

  const apply = () => {
    if (!source) return;
    const [kind, key] = source.split(':');
    const src: PickSource =
      kind === 'special' ? { kind: 'special', group: key as 'a' | 'b' | 'c' } : { kind: 'preset', key };
    const toN = (v: string) => Math.max(0, Math.min(15, Number(v) || 0));
    const picked = pickByIndicator(src, toN(hotN), toN(coolN), hotcool, special);
    const label = options.find((o) => o.value === source)?.label ?? source;
    onPick(picked, isPreset ? `${label} HOT ${toN(hotN)} + COOL ${toN(coolN)}` : label);
  };

  if (options.length === 0) return null;
  return (
    <div className="mb-3 space-y-2 rounded-lg bg-muted/50 p-3">
      <div className="relative flex items-center gap-1.5">
        <span className="text-[13px] font-medium">통계지표로 채우기</span>
        <HelpTip label="통계지표로 채우기">
          <p>고른 지표의 번호를 번호판에 한 번에 올립니다.</p>
          <p>고정수 중심은 그 중심의 점수가 강한 순(HOT 높은 순, COOL 낮은 순)으로 뽑습니다.</p>
        </HelpTip>
        {isPreset && (
          <span className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
            HOT
            <Input value={hotN} onChange={(e) => setHotN(e.target.value)} aria-label="HOT 개수" className="h-5 w-9 px-1 text-center text-xs text-foreground" />
            COOL
            <Input value={coolN} onChange={(e) => setCoolN(e.target.value)} aria-label="COOL 개수" className="h-5 w-9 px-1 text-center text-xs text-foreground" />
          </span>
        )}
      </div>
      <div className="flex gap-1.5">
        <select
          value={source}
          onChange={(e) => setSource(e.target.value)}
          aria-label="통계지표"
          className="h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-[13px]"
        >
          <option value="">선택 안 함</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <Button size="sm" variant="outline" className="h-8 shrink-0 px-2.5 text-xs" onClick={apply} disabled={!source}>
          번호판에 올리기
        </Button>
      </div>
    </div>
  );
}

/** 지난 회차 때 만든 번호·조합 안내 */
function StaleNote({ children }: { children: React.ReactNode }) {
  return <p className="mb-1.5 rounded-md bg-amber-400/10 px-2.5 py-1.5 text-xs text-amber-200">{children}</p>;
}

export function AiAssistant({
  inning,
  oddeven,
  hotcool,
  special,
}: {
  inning: number | null;
  oddeven: WinspotOddEven | null;
  hotcool: WinspotHotCool | null;
  special: WinspotSpecial | null;
}) {
  const { focused } = useNumberFocus();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [activeRequest, setActiveRequest] = useState<string | null>(null);

  const [history, setHistory] = useState<WinspotConversationSummary[]>([]);
  const [historyError, setHistoryError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(() => localStorage.getItem(SIDEBAR_KEY) !== 'closed');
  /** 번호판이 지금 대화에서 나온 것이 아님 (지난 대화를 연 뒤 새 제안을 받기 전) */
  const boardFromOther = useRef(false);

  const [cells, setCells] = useState<Record<number, CellState>>({});
  /** 회차가 바뀌기 전에 만든 번호판·조합이면 그때의 회차 */
  const [boardFrom, setBoardFrom] = useState<number | null>(null);
  const [resultFrom, setResultFrom] = useState<number | null>(null);
  const [pickNote, setPickNote] = useState('');
  const [proposal, setProposal] = useState<WinspotProposedNumbers | null>(null);
  const [count, setCount] = useState('10');
  const [ruleMode, setRuleMode] = useState<RuleMode>('oddeven');
  const [point, setPoint] = usePointFilter();
  const [maxPairs, setMaxPairs] = useMaxPairs();
  const [zones, setZones] = useZoneMax();
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');
  const [result, setResult] = useState<WinspotGenerateResult | null>(null);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [addedMsg, setAddedMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [savingWeb, setSavingWeb] = useState(false);

  const [usage, setUsage] = useState<WinspotUsage | null>(null);
  const loadUsage = useCallback(async () => {
    const r = await ipc.winspotGet<WinspotUsage>('/api/app/usage');
    if (r.ok) setUsage(r.data);
  }, []);
  useEffect(() => {
    void loadUsage();
  }, [loadUsage]);

  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  /** 입력 내용에 맞춰 높이를 늘린다 (최대 max-h-40) */
  const autoGrow = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };
  const activeRef = useRef<string | null>(null);
  activeRef.current = activeRequest;

  const pool = useMemo(
    () => Object.entries(cells).filter(([, s]) => s !== 'none').map(([n]) => Number(n)).sort((a, b) => a - b),
    [cells],
  );
  const fixed = useMemo(
    () => Object.entries(cells).filter(([, s]) => s === 'fixed').map(([n]) => Number(n)).sort((a, b) => a - b),
    [cells],
  );
  const reasonOf = useMemo(() => new Map(proposal?.reasons.map((r) => [r.num, r.reason]) ?? []), [proposal]);

  const showResult = useCallback((r: WinspotGenerateResult) => {
    setResult(r);
    setResultFrom(null);
    setChecked(new Set(r.combinations.map((_, i) => i)));
    setAddedMsg('');
    setSaveError('');
  }, []);

  // 회차가 바뀌어도 만들던 번호와 조합은 지우지 않고, 지난 회차 것이라고 표시한다
  const prevInning = useRef(inning);
  const hasBoard = pool.length > 0;
  const hasResult = result !== null;
  useEffect(() => {
    const prev = prevInning.current;
    if (inning === null || inning === prev) return;
    prevInning.current = inning;
    if (prev === null) return;
    if (hasBoard) setBoardFrom((f) => f ?? prev);
    if (hasResult) setResultFrom((f) => f ?? prev);
  }, [inning, hasBoard, hasResult]);
  useEffect(() => {
    if (!hasBoard) setBoardFrom(null);
  }, [hasBoard]);

  /* 지난 대화 목록 (서버에 저장되어 있어 어느 PC 에서나 같다) */
  const loadHistory = useCallback(async () => {
    const r = await ipc.winspotGet<WinspotConversationList>('/api/app/ai/conversation');
    if (r.ok) setHistory(r.data.conversations);
    setHistoryError(r.ok ? '' : `대화 목록을 불러오지 못했습니다. ${r.error}`);
  }, []);
  // 다른 PC 에서 나눈 대화도 보이도록 창으로 돌아올 때마다 새로 읽는다
  useEffect(() => {
    const onFocus = () => void loadHistory();
    onFocus();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loadHistory]);
  /** 답변이 끝나면 목록에 올리고, 아직 요약 제목이 없으면 만든다 (실패하면 다음 답변 뒤에 다시 시도) */
  const titled = useRef(new Set<string>());
  const refreshAfterAnswer = useCallback(
    async (id: string) => {
      await loadHistory();
      if (titled.current.has(id)) return;
      const r = await ipc.aiSummarizeTitle(id);
      if (!r.ok || !r.data.title) return;
      titled.current.add(id);
      await loadHistory();
      void loadUsage();
      notifyUsageChanged();
    },
    [loadHistory, loadUsage],
  );
  const conversationRef = useRef(conversationId);
  conversationRef.current = conversationId;

  /* AI 이벤트 수신 */
  useEffect(() => {
    return ipc.onAiEvent((requestId, ev: WinspotAiEvent) => {
      if (requestId !== activeRef.current) return;
      setMessages((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (!last || last.role !== 'assistant') return prev;
        const m = { ...last };
        if (ev.type === 'text') m.text += ev.delta;
        else if (ev.type === 'tool') m.tools = [...m.tools, ev.label];
        else if (ev.type === 'done') {
          m.usage = ev.usage;
          m.pending = false;
        } else if (ev.type === 'error') {
          m.error = ev.message;
          m.pending = false;
        } else if (ev.type === 'end') m.pending = false;
        next[next.length - 1] = m;
        return next;
      });
      if (ev.type === 'start') {
        conversationRef.current = ev.conversationId;
        setConversationId(ev.conversationId);
      }
      if (ev.type === 'numbers') {
        setProposal(ev.payload);
        setBoardFrom(null);
        boardFromOther.current = false;
        setPickNote(`AI 제안 → ${ev.payload.numbers.length}개`);
        setCells(Object.fromEntries(ev.payload.numbers.map((n) => [n, 'pool' as CellState])));
      }
      if (ev.type === 'combinations') showResult(ev.payload);
      // end 는 done/error 없이 끊긴 경우의 정리용. invoke 의 응답은 이벤트보다 먼저 올 수 있어 기준으로 쓰지 않는다
      if (ev.type === 'done' || ev.type === 'error' || ev.type === 'end') {
        setActiveRequest(null);
        void loadUsage();
        notifyUsageChanged();
        if (ev.type === 'done' && conversationRef.current) void refreshAfterAnswer(conversationRef.current);
      }
    });
  }, [showResult, loadUsage, refreshAfterAnswer]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages]);

  const send = async (text: string) => {
    const msg = text.trim();
    if (!msg || activeRequest) return;
    const requestId = uid();
    setInput('');
    requestAnimationFrame(() => autoGrow(inputRef.current));
    setMessages((prev) => [
      ...prev,
      { id: uid(), role: 'user', text: msg, tools: [] },
      { id: requestId, role: 'assistant', text: '', tools: [], pending: true },
    ]);
    setActiveRequest(requestId);
    activeRef.current = requestId;
    // 사용자가 번호판을 직접 고쳤으면 그 상태를 함께 알려준다
    const boardNote =
      pool.length > 0 && (boardFromOther.current || (proposal && pool.join(',') !== proposal.numbers.join(',')))
        ? `[사용자가 번호판을 수정함 — 풀: ${pool.join(', ')}${fixed.length ? ` / 고정: ${fixed.join(', ')}` : ''}]\n`
        : '';
    await ipc.aiChat(requestId, boardNote + msg, conversationId);
  };

  const stop = () => {
    if (activeRequest) void ipc.aiCancel(activeRequest);
    setMessages((prev) => prev.map((m) => (m.id === activeRequest ? { ...m, pending: false, error: '중단했습니다.' } : m)));
    setActiveRequest(null);
  };

  /** 가장 최근에 연 대화 요청 번호 */
  const openSeq = useRef(0);
  const newConversation = () => {
    if (activeRequest) stop();
    openSeq.current++; // 불러오던 대화가 있으면 무시한다
    setMessages([]);
    setConversationId(null);
    boardFromOther.current = false;
    inputRef.current?.focus();
  };

  /** 지난 대화 열기. 번호판과 생성 결과는 만들던 그대로 둔다 */
  const openConversation = async (id: string) => {
    if (activeRef.current || id === conversationId) return;
    const seq = ++openSeq.current;
    const r = await ipc.winspotGet<WinspotConversationDetail>(`/api/app/ai/conversation/detail?id=${id}`);
    // 불러오는 사이 질문을 보냈거나 다른 대화를 골랐으면 그쪽을 따른다
    if (activeRef.current || seq !== openSeq.current) return;
    if (!r.ok) {
      await loadHistory();
      setHistoryError(r.error);
      return;
    }
    setHistoryError('');
    boardFromOther.current = true;
    setConversationId(r.data.id);
    setMessages(r.data.messages.map((m) => ({ ...m, id: uid() })));
  };

  const deleteConversation = async (id: string) => {
    if (activeRef.current) return;
    const r = await ipc.aiDeleteConversation(id);
    if (!r.ok) return setHistoryError(`대화를 지우지 못했습니다. ${r.error}`);
    if (id === conversationRef.current && !activeRef.current) newConversation();
    await loadHistory();
  };

  const toggleSidebar = () => {
    localStorage.setItem(SIDEBAR_KEY, sidebarOpen ? 'closed' : 'open');
    setSidebarOpen(!sidebarOpen);
  };

  const toggleCell = (n: number) => {
    setCells((prev) => {
      const cur = prev[n] ?? 'none';
      const next: CellState = cur === 'none' ? 'pool' : cur === 'pool' ? 'fixed' : 'none';
      return { ...prev, [n]: next };
    });
  };

  /**
   * 1~5개만 골랐을 때: 고른 번호 그대로 반자동 조합 하나를 결과 목록 끝에 붙인다 (서버를 거치지 않는다).
   * 나머지는 판매점에서 게임마다 다르게 채워지므로 같은 번호로 여러 개 만들 수 있다
   */
  const addSemiAuto = () => {
    const prev = result?.combinations ?? [];
    const odd = pool.filter((n) => n % 2 === 1).length;
    const combo = {
      numbers: pool,
      sum: pool.reduce((a, b) => a + b, 0),
      ac: 0,
      oddEven: { odd, even: pool.length - odd },
    };
    setResult({
      ...(result ?? { inning: inning ?? 0, poolSize: pool.length, totalCombinations: 0, passedCount: 0, blockedBy: {} }),
      combinations: [...prev, combo],
    });
    setChecked((c) => new Set(c).add(prev.length));
    setAddedMsg('');
    setSaveError('');
  };

  const generate = async () => {
    setGenError('');
    if (pool.length === 0) return setGenError('번호판에서 번호를 골라 주세요.');
    if (pool.length < 6) return addSemiAuto();
    const n = parseCount(count);
    if (n === null) return setGenError(`조합 수는 1~${MAX_COMBOS} 사이로 입력해 주세요.`);
    const range = pointParams(point);
    if (!range) return setGenError(POINT_INPUT_ERROR);
    const zoneError = zoneInputError(zones, pool);
    if (zoneError) return setGenError(zoneError);
    setGenerating(true);
    const r = await ipc.winspotGenerate({ pool, fixed, count: n, positionRules: rulesFor(ruleMode, oddeven), conditions: withMaxPairs([], maxPairs) ?? [], ...zoneParams(zones), ...range });
    setGenerating(false);
    if (!r.ok) setGenError(r.error);
    else if (pointIgnored(point, r.data.combinations)) setGenError(POINT_SERVER_ERROR);
    else if (zoneIgnored(zones, r.data.combinations)) setGenError(ZONE_SERVER_ERROR);
    else showResult(r.data);
  };

  /** 만든 조합만 지운다. 번호판과 조건은 그대로 둔다 */
  const clearResult = () => {
    setResult(null);
    setResultFrom(null);
    setChecked(new Set());
    setAddedMsg('');
    setSaveError('');
  };

  const addToPrint = async () => {
    if (!result) return;
    const groups = result.combinations.filter((_, i) => checked.has(i)).map((c) => c.numbers);
    if (groups.length === 0) return;
    setSaveError('');
    const added = await ipc.addToPrintList(groups);
    // 복기용 기록: 실패해도 인쇄 목록 추가는 이미 끝났으므로 안내만 한다
    // 회차는 서버가 정한다(다음 추첨 회차). 화면의 회차는 잠시 늦을 수 있다
    // 반자동 조합은 번호판을 바꿔 가며 모을 수 있으므로, 조합에 쓴 번호를 모두 풀에 넣는다
    // 조건 세트로 만든 조합은 번호판과 관계가 없다
    const usedPool = [...new Set([...(result.setName ? [] : pool), ...groups.flat()])].sort((a, b) => a - b);
    const rec = await ipc.winspotRecordPicks({ inning: null, label: result.setName ? `조건 세트 ${result.setName}` : pickNote || null, pool: usedPool, combos: groups });
    setAddedMsg(
      printListMessage(groups.length, added) +
        (rec.ok ? ` (${rec.data.inning}회 복기 기록에 저장)` : ` 복기 기록 저장은 실패했습니다: ${rec.error}`),
    );
  };

  const saveToFile = async () => {
    if (!result) return;
    const groups = result.combinations.filter((_, i) => checked.has(i)).map((c) => c.numbers);
    if (groups.length === 0) return;
    setAddedMsg('');
    setSaveError('');
    setSaving(true);
    const r = await ipc.saveCombinations(groups, `${inning ? `${inning}회_` : ''}조합_${groups.length}개.txt`);
    setSaving(false);
    if (r.status === 'saved') setAddedMsg(`${groups.length}개 조합을 ${r.fileName} 파일로 저장했습니다.`);
    else if (r.status === 'error') setSaveError(r.error);
  };

  /** 웹 예상번호리스트는 번호 6개가 모두 있는 조합만 받는다 */
  const webGroups = result ? result.combinations.filter((c, i) => checked.has(i) && c.numbers.length === 6).map((c) => c.numbers) : [];
  const saveToWeb = async () => {
    if (!result || webGroups.length === 0) return;
    const semiAuto = checked.size - webGroups.length;
    setAddedMsg('');
    setSaveError('');
    setSavingWeb(true);
    // 회차가 바뀌기 전에 만든 조합은 인쇄 목록과 같이 지금 회차로 저장한다
    const r = await ipc.winspotSaveMyNumbers({
      inning: resultFrom === null && result.inning > 0 ? result.inning : null,
      group: result.setName ?? null,
      combos: webGroups,
    });
    setSavingWeb(false);
    if (!r.ok) return setSaveError(`예상번호리스트에 저장하지 못했습니다. ${r.error}`);
    const { inning: savedInning, group, saved, skipped } = r.data;
    setAddedMsg(
      (saved > 0 ? `${savedInning}회 예상번호리스트에 ${saved}개를 저장했습니다. (그룹: ${group})` : `${savedInning}회 예상번호리스트에 새로 저장한 조합이 없습니다.`) +
        (skipped > 0 ? ` 이미 있는 ${skipped}개는 건너뛰었습니다.` : '') +
        (semiAuto > 0 ? ` 반자동 ${semiAuto}개는 저장할 수 없어 뺐습니다.` : ''),
    );
  };

  const busy = !!activeRequest;

  /* ── 클립보드 ── */
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copy = async (key: string, text: string) => {
    if (!text.trim()) return;
    await ipc.copyText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 1500);
  };
  const conversationText = () =>
    messages
      .filter((m) => m.text.trim())
      .map((m) => `${m.role === 'user' ? '[나]' : '[AI]'}\n${m.text.trim()}`)
      .join('\n\n');
  const CopyButton = ({ k, text, label }: { k: string; text: string; label?: string }) => (
    <button
      type="button"
      onClick={() => void copy(k, text)}
      className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
      title="클립보드에 복사"
    >
      {copiedKey === k ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
      {copiedKey === k ? '복사됨' : (label ?? '복사')}
    </button>
  );

  return (
    <div
      className={cn(
        'grid h-full min-h-0',
        sidebarOpen ? 'grid-cols-[232px_minmax(0,1fr)_380px]' : 'grid-cols-[48px_minmax(0,1fr)_380px]',
      )}
    >
      <ConversationSidebar
        items={history}
        currentId={conversationId}
        open={sidebarOpen}
        busy={busy}
        error={historyError}
        onToggle={toggleSidebar}
        onNew={newConversation}
        onSelect={(id) => void openConversation(id)}
        onDelete={(id) => void deleteConversation(id)}
      />

      {/* ── 대화 ── */}
      <div className="flex min-h-0 min-w-0 flex-col border-r">
        <ScrollRing
          scrollRef={listRef}
          className="flex-1"
          contentClassName={cn('space-y-3 p-4', messages.length === 0 && 'h-full')}
        >
          {messages.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <Sparkles className="h-6 w-6 text-primary" />
              <p className="text-sm text-muted-foreground">
                WinSpot 통계를 바탕으로 번호를 추리고 조합을 만듭니다.
                <br />
                최종 선택은 직접 하세요.
              </p>
              <div className="flex flex-wrap justify-center gap-1.5">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void send(q)}
                    className="rounded-lg border px-3 py-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m) =>
            m.role === 'user' ? (
              <div key={m.id} className="group flex items-end justify-end gap-1">
                <span className="opacity-0 transition-opacity group-hover:opacity-100">
                  <CopyButton k={m.id} text={m.text} />
                </span>
                <div className="max-w-[80%] select-text whitespace-pre-wrap rounded-xl bg-primary px-3.5 py-2.5 text-sm text-primary-foreground">
                  {m.text}
                </div>
              </div>
            ) : (
              <div key={m.id} className="max-w-[92%] space-y-1.5">
                {m.tools.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {m.tools.map((t, i) => (
                      <Chip key={i}>
                        <Check className="h-3 w-3" />
                        {t}
                      </Chip>
                    ))}
                  </div>
                )}
                {m.text && (
                  <div className="select-text rounded-xl bg-card px-4 py-3">
                    <RichText text={m.text} />
                  </div>
                )}
                {m.pending && (
                  <div className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    {m.tools.length ? `${m.tools[m.tools.length - 1]} 중…` : '분석 중…'}
                  </div>
                )}
                {m.error && <p className="text-[13px] text-destructive">{m.error}</p>}
                {(m.usage || (!m.pending && m.text)) && (
                  <div className="flex items-center gap-2">
                    {!m.pending && m.text && <CopyButton k={m.id} text={m.text} />}
                    {m.usage && (
                      <span className="text-xs text-muted-foreground">
                        토큰 입력 {m.usage.inputTokens.toLocaleString()} · 캐시 {m.usage.cacheReadTokens.toLocaleString()} · 출력{' '}
                        {m.usage.outputTokens.toLocaleString()}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ),
          )}
        </ScrollRing>

        <form
          className="px-4 pb-3 pt-1"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          {/* 카카오톡처럼 입력란 하나 안에 도구 버튼과 전송 버튼을 함께 둔다 */}
          <div className="flex flex-col rounded-xl border border-input bg-card transition-colors focus-within:border-primary">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                autoGrow(e.currentTarget);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              placeholder="메시지 입력 (Enter 전송, Shift+Enter 줄바꿈)"
              rows={1}
              className="max-h-40 min-h-[40px] w-full resize-none bg-transparent px-4 pt-3 text-sm leading-relaxed outline-none placeholder:text-muted-foreground/70"
            />
            <div className="flex items-center gap-0.5 px-2 pb-2">
              <button
                type="button"
                onClick={newConversation}
                title="새 대화"
                className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <MessageSquarePlus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void copy('__all', conversationText())}
                disabled={messages.every((m) => !m.text.trim())}
                title="대화 전체 복사"
                className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
              >
                {copiedKey === '__all' ? <Check className="h-4 w-4 text-emerald-300" /> : <ClipboardCopy className="h-4 w-4" />}
              </button>
              {copiedKey === '__all' && <span className="text-xs text-emerald-300">대화를 복사했습니다</span>}
              {busy ? (
                <button
                  type="button"
                  onClick={stop}
                  title="중단"
                  className="ml-auto flex h-8 items-center gap-1 rounded-full bg-muted px-3 text-[13px] font-medium hover:bg-muted/70"
                >
                  <Square className="h-3 w-3 fill-current" />
                  중단
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  title="전송 (Enter)"
                  className="ml-auto flex h-8 items-center gap-1 rounded-full bg-primary px-3.5 text-[13px] font-semibold text-primary-foreground hover:bg-primary/90 disabled:bg-muted disabled:text-muted-foreground"
                >
                  <Send className="h-3.5 w-3.5" />
                  전송
                </button>
              )}
            </div>
          </div>
          {usage && (
            <p className="mt-1.5 px-2 text-xs text-muted-foreground" title={usage.note}>
              {usage.month.replace('-', '년 ')}월 AI 사용: 대화 {usage.chat.turns}회 · 브리핑 {usage.briefing.count}회
              {usage.deep ? ` · 심층 분석 ${usage.deep.count}회` : ''} · 약{' '}
              {usage.totalKrw.toLocaleString()}원 (${usage.totalUsd.toFixed(2)}, 추정)
            </p>
          )}
        </form>
      </div>

      {/* ── 번호판 · 조합 ── */}
      <aside className="flex min-h-0 flex-col bg-card">
        <ScrollRing className="flex-1" contentClassName="flex h-full min-h-min flex-col px-5 py-4 [&>*]:shrink-0">
        <div className="relative mb-2 flex items-center gap-1.5">
          <h3 className="text-[15px] font-semibold">
            <TitleIcon name="board" />
            번호판
          </h3>
          <HelpTip label="번호판">
            <p>번호를 누를 때마다 풀에 넣기 → 고정 → 빼기로 바뀝니다. 흰 테두리가 고정한 번호입니다.</p>
            <p>AI가 제안한 번호에 마우스를 올리면 근거가 보입니다.</p>
          </HelpTip>
          <span className="ml-auto text-xs text-muted-foreground">
            풀 {pool.length}개{fixed.length ? ` · 고정 ${fixed.length}` : ''}
            {pool.length > 0 && (
              <span className="ml-1">
                <CopyButton k="__pool" text={pool.join(', ')} label="번호 복사" />
              </span>
            )}
          </span>
        </div>
        <IndicatorPicker
          hotcool={hotcool}
          special={special}
          onPick={(picked, label) => {
            setBoardFrom(null);
            setProposal({ numbers: picked.numbers, reasons: picked.reasons, replaced: [] });
            setCells(Object.fromEntries(picked.numbers.map((n) => [n, 'pool' as CellState])));
            setPickNote(`${label} → ${picked.numbers.length}개`);
          }}
        />
        {pickNote && <p className="mb-1.5 text-xs text-foreground">{pickNote}</p>}
        {boardFrom !== null && <StaleNote>{boardFrom}회 때 고른 번호입니다. {inning}회 데이터로 다시 골라 주세요.</StaleNote>}
        {/* 로또 OMR 용지와 같은 배열: 한 줄에 7개 */}
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: 45 }, (_, i) => i + 1).map((n) => {
            const st = cells[n] ?? 'none';
            return (
              <button
                key={n}
                type="button"
                onClick={() => toggleCell(n)}
                title={reasonOf.get(n) ?? undefined}
                className={cn(
                  'relative flex h-7 items-center justify-center rounded-md text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring font-semibold tabular-nums',
                  st === 'none' && 'bg-muted text-muted-foreground hover:bg-muted/70',
                  st !== 'none' && ballClass(n),
                  st === 'fixed' && 'ring-2 ring-foreground ring-offset-2 ring-offset-card',
                  // 클릭은 풀·고정에 쓰므로 번호판은 다른 곳에서 고른 번호를 표시만 한다
                  focused === n && cn(FOCUS_CLASS, st === 'none' && 'text-foreground', st === 'fixed' ? 'ring-foreground ring-offset-primary' : 'ring-primary'),
                )}
              >
                {n}
              </button>
            );
          })}
          {pool.length > 0 && (
            <button
              type="button"
              className="col-span-4 self-center justify-self-end text-xs text-muted-foreground underline hover:text-foreground"
              onClick={() => setCells({})}
            >
              번호판 비우기
            </button>
          )}
        </div>

        {proposal && proposal.replaced.length > 0 && (
          <div className="mt-3 rounded-lg bg-muted/50 p-3 text-xs">
            <b>AI 교체</b>
            {proposal.replaced.map((r, i) => (
              <div key={i}>
                {r.removed} → {r.added}: {r.reason}
              </div>
            ))}
          </div>
        )}

        <div className="mt-3 space-y-2 border-t pt-3">
          <div className="relative flex items-center gap-1.5">
            <h3 className="text-[15px] font-semibold">
              <TitleIcon name="combo" />
              조합 생성
            </h3>
            <HelpTip label="조합 생성">
              <p>조합 수는 1~{MAX_COMBOS} 사이로 직접 넣거나 버튼으로 고릅니다.</p>
              <p>점수는 winspot.kr 당첨번호리스트의 점수와 같은 방식으로 계산합니다. 1·2·3·4·5처럼 한쪽으로 몰린 조합은 대부분 점수가 낮습니다.</p>
              <p>연속번호는 이어진 번호 쌍을 셉니다. 1·2·3은 2쌍, 1·2·3·4·5는 4쌍입니다.</p>
              <p>번호대는 한 조합에 넣을 개수입니다. 1~2를 고르면 1개나 2개가 꼭 들어가고, 0을 고르면 그 번호대를 넣지 않습니다. -는 제한 없음입니다.</p>
              <p>홀짝추세를 쓰면 아래 자리별 패턴에 맞는 조합만 만듭니다. 흐린 줄은 적용하지 않는 패턴입니다.</p>
              <p>고른 번호가 6개보다 적으면 누를 때마다 반자동 조합을 1개씩 더하고, 조합 수·점수·연속번호·번호대·홀짝추세는 쓰지 않습니다.</p>
            </HelpTip>
          </div>
          <div className="overflow-hidden rounded-lg border">
            {/* 홀짝추세를 바꿔도 칸이 움직이지 않게 너비를 고정한다 */}
            <table className="w-full table-fixed border-collapse text-[13px]">
              <colgroup>
                <col className="w-[76px]" />
                <col span={6} />
              </colgroup>
              <tbody className="divide-y">
                <tr>
                  <RowHead className="py-1.5">조합 수</RowHead>
                  <Cell left colSpan={6} className="px-2 py-1.5">
                    <CountPicker value={count} onChange={setCount} />
                  </Cell>
                </tr>
                <tr>
                  <RowHead className="py-1.5">점수</RowHead>
                  <Cell left colSpan={6} className="px-2 py-1.5">
                    <PointPicker value={point} onChange={setPoint} />
                  </Cell>
                </tr>
                <tr>
                  <RowHead className="py-1.5">연속번호</RowHead>
                  <Cell left colSpan={6} className="px-2 py-1.5">
                    <MaxPairsPicker value={maxPairs} onChange={setMaxPairs} />
                  </Cell>
                </tr>
                <tr>
                  <RowHead className="py-1.5">
                    번호대
                    <span className="block text-[11px] font-normal text-muted-foreground">(개수)</span>
                  </RowHead>
                  <Cell left colSpan={6} className="px-1 py-1.5">
                    <ZonePicker short value={zones} onChange={setZones} />
                  </Cell>
                </tr>
                <tr>
                  <RowHead className="py-1.5">홀짝추세</RowHead>
                  <Cell left colSpan={6} className="px-2 py-1.5">
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          ['off', '안 씀'],
                          ['oddeven', '홀짝만'],
                          ['lowhigh', '저고만'],
                          ['full', '홀짝+저고'],
                        ] as [RuleMode, string][]
                      ).map(([k, label]) => (
                        <ChoiceButton
                          key={k}
                          selected={ruleMode === k}
                          onClick={() => setRuleMode(k)}
                          disabled={k !== 'off' && !oddeven}
                          className="px-1.5 py-0.5 text-xs"
                        >
                          {label}
                        </ChoiceButton>
                      ))}
                    </div>
                  </Cell>
                </tr>
                {oddeven && (
                  <>
                    <tr className="bg-muted/70 text-xs text-muted-foreground">
                      <th scope="row" className="px-3 py-1 text-left font-medium">
                        자리
                      </th>
                      {oddeven.positions.map((p) => (
                        <th key={p.position} scope="col" className="border-l py-1 font-medium">
                          {p.position}
                        </th>
                      ))}
                    </tr>
                    <PatternRow
                      label="홀짝"
                      values={oddeven.positions.map((p) => p.prediction.oddEven)}
                      applied={ruleMode === 'oddeven' || ruleMode === 'full'}
                    />
                    <PatternRow
                      label="저고"
                      values={oddeven.positions.map((p) => p.prediction.lowHigh)}
                      applied={ruleMode === 'lowhigh' || ruleMode === 'full'}
                    />
                  </>
                )}
              </tbody>
            </table>
          </div>
          <Button size="sm" className="h-8 w-full gap-1.5" onClick={() => void generate()} disabled={generating || pool.length === 0}>
            {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
            {pool.length > 0 && pool.length < 6 ? `고른 ${pool.length}개로 반자동 조합 1개 추가` : '번호판으로 조합 만들기'}
          </Button>
          {genError && <p className="text-[13px] text-destructive">{genError}</p>}
        </div>

        {result && (
          // 목록만 남은 높이 안에서 스크롤해, 아래 버튼이 늘 보이게 한다
          <div className="mt-3 flex flex-[1_1_0px] flex-col gap-2 border-t pt-3 [&>*]:shrink-0">
            <div className="flex items-baseline justify-between">
              <h3 className="text-[15px] font-semibold">
                <TitleIcon name="list" />
                생성 결과
              </h3>
              <span className="text-xs text-muted-foreground">
                {result.totalCombinations > 0 &&
                  `${result.sampled ? '무작위 ' : ''}${result.totalCombinations.toLocaleString()}개 중 ${result.passedCount.toLocaleString()}개 통과`}
                {checked.size > 0 && (
                  <span className="ml-1">
                    <CopyButton
                      k="__combos"
                      text={result.combinations
                        .filter((_, i) => checked.has(i))
                        .map((c) => c.numbers.join(','))
                        .join('\n')}
                      label={`조합 복사 (${checked.size})`}
                    />
                  </span>
                )}
              </span>
            </div>
            {result.setName && (
              <p className="text-xs text-muted-foreground">
                조건 세트 <b className="text-foreground">{result.setName}</b> · {result.inning}회
              </p>
            )}
            {resultFrom !== null && (
              <StaleNote>
                {resultFrom}회 때 만든 조합입니다. 지금 추가하면 {inning}회 조합으로 기록됩니다.
              </StaleNote>
            )}
            {result.combinations.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">
                조건을 통과한 조합이 없습니다. 점수·연속번호·번호대·홀짝추세를 완화하거나 풀을 늘려 보세요.
              </p>
            ) : (
              <div
                className="-mx-1 max-h-max flex-[1_1_0px] space-y-2 overflow-y-auto p-1"
                style={{ minHeight: Math.min(112, result.combinations.length * 32) }}
              >
                {result.combinations.map((c, i) => (
                  <label key={i} className="flex cursor-pointer items-center gap-2">
                    <Checkbox
                      checked={checked.has(i)}
                      onCheckedChange={(v) =>
                        setChecked((prev) => {
                          const next = new Set(prev);
                          if (v === true) next.add(i);
                          else next.delete(i);
                          return next;
                        })
                      }
                      className="h-3.5 w-3.5"
                    />
                    <div className="flex gap-1">
                      {c.numbers.map((n) => (
                        <Ball key={n} n={n} size="sm" />
                      ))}
                      {Array.from({ length: 6 - c.numbers.length }, (_, k) => (
                        <span
                          key={`auto-${k}`}
                          title="판매점에서 자동으로 채워지는 번호"
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-dashed border-muted-foreground/60 text-xs font-semibold text-muted-foreground"
                        >
                          ?
                        </span>
                      ))}
                    </div>
                    <span className="ml-auto whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                      {c.numbers.length < 6
                        ? `반자동 · ${c.numbers.length}개 선택`
                        : `${c.point === undefined ? '' : `${c.point}점 · `}합${c.sum} · AC${c.ac} · ${c.oddEven.odd}:${c.oddEven.even}`}
                    </span>
                  </label>
                ))}
              </div>
            )}
            {Object.keys(result.blockedBy).length > 0 && (
              <p className="text-xs text-muted-foreground">
                차단: {Object.entries(result.blockedBy).map(([k, v]) => `${k} ${v.toLocaleString()}`).join(' · ')}
              </p>
            )}
            {result.combinations.length > 0 && (
              <div className="flex gap-1.5">
                <Button size="sm" className="h-8 flex-1 px-2" onClick={() => void addToPrint()} disabled={checked.size === 0}>
                  인쇄 목록에 추가 ({checked.size})
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1 px-2"
                  onClick={() => void saveToFile()}
                  disabled={checked.size === 0 || saving}
                  title="고른 조합을 txt 파일로 저장"
                >
                  파일 저장
                </Button>
                <Button size="sm" variant="outline" className="h-8 gap-1 px-2" onClick={clearResult} title="만든 조합을 모두 지우기 (번호판은 그대로)">
                  조합 지우기
                </Button>
              </div>
            )}
            {result.combinations.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 w-full gap-1 px-2"
                onClick={() => void saveToWeb()}
                disabled={webGroups.length === 0 || savingWeb}
                title="고른 조합을 winspot.kr 예상번호리스트에 저장"
              >
                {savingWeb && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                예상번호리스트에 저장 ({webGroups.length})
              </Button>
            )}
            {addedMsg && <p className="text-[13px] text-emerald-300">{addedMsg}</p>}
            {saveError && <p className="text-[13px] text-destructive">{saveError}</p>}
          </div>
        )}
        </ScrollRing>
      </aside>
    </div>
  );
}
