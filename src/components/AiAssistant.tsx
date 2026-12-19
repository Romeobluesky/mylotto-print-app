import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ClipboardCopy, Copy, Loader2, MessageSquarePlus, Send, Sparkles, Square, Trash2, Wand2 } from 'lucide-react';
import type {
  PositionRule,
  WinspotAiEvent,
  WinspotAiUsage,
  WinspotGenerateResult,
  WinspotHotCool,
  WinspotOddEven,
  WinspotProposedNumbers,
  WinspotSpecial,
  WinspotUsage,
} from '@shared/index';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { ipc } from '@/ipc/client';
import { cn } from '@/lib/utils';

/**
 * AI 분석 비서 화면 (2단계)
 * 왼쪽: 대화 / 오른쪽: 유력수 번호판 → 조합 생성 → 인쇄 목록에 추가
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
type RuleMode = 'off' | 'oddeven' | 'full';

const QUICK_PROMPTS = [
  '이번 회차 주력 지표 브리핑해줘',
  '유력수 15개 알려줘',
  '번호판의 유력수로 10조합 만들어줘',
];

const uid = () => `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

function ballClass(n: number): string {
  if (n <= 10) return 'bg-amber-400 text-white';
  if (n <= 20) return 'bg-sky-500 text-white';
  if (n <= 30) return 'bg-rose-500 text-white';
  if (n <= 40) return 'bg-slate-500 text-white';
  return 'bg-emerald-500 text-white';
}

/* 아주 단순한 마크다운: **굵게**, 줄머리 '- ' 목록 */
function RichText({ text }: { text: string }) {
  return (
    <div className="space-y-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed">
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
  return oddeven.positions.map((p) =>
    mode === 'full' ? (p.prediction.pattern as PositionRule) : (p.prediction.oddEven as PositionRule),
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
    <div className="mb-3 space-y-1.5 rounded border bg-muted/30 p-2">
      <div className="text-[11px] font-semibold">통계지표로 채우기</div>
      <select
        value={source}
        onChange={(e) => setSource(e.target.value)}
        className="h-7 w-full rounded border bg-background px-1.5 text-xs"
      >
        <option value="">선택 안 함</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <div className="flex items-center gap-1.5 text-[11px]">
        {isPreset && (
          <>
            <span className="text-muted-foreground">HOT</span>
            <Input value={hotN} onChange={(e) => setHotN(e.target.value)} className="h-6 w-10 px-1 text-xs" />
            <span className="text-muted-foreground">COOL</span>
            <Input value={coolN} onChange={(e) => setCoolN(e.target.value)} className="h-6 w-10 px-1 text-xs" />
          </>
        )}
        <Button
          size="sm"
          variant="outline"
          className="ml-auto h-6 px-2 text-[11px]"
          onClick={apply}
          disabled={!source}
        >
          번호판에 올리기
        </Button>
      </div>
      <p className="text-[10px] text-muted-foreground">
        고정수 중심은 그 중심의 점수가 강한 순(HOT 높은 순, COOL 낮은 순)으로 뽑습니다.
      </p>
    </div>
  );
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
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [activeRequest, setActiveRequest] = useState<string | null>(null);

  const [cells, setCells] = useState<Record<number, CellState>>({});
  const [pickNote, setPickNote] = useState('');
  const [proposal, setProposal] = useState<WinspotProposedNumbers | null>(null);
  const [count, setCount] = useState('10');
  const [ruleMode, setRuleMode] = useState<RuleMode>('oddeven');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');
  const [result, setResult] = useState<WinspotGenerateResult | null>(null);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [addedMsg, setAddedMsg] = useState('');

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
    setChecked(new Set(r.combinations.map((_, i) => i)));
    setAddedMsg('');
  }, []);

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
        }
        next[next.length - 1] = m;
        return next;
      });
      if (ev.type === 'start') setConversationId(ev.conversationId);
      if (ev.type === 'numbers') {
        setProposal(ev.payload);
        setPickNote(`AI 제안 → ${ev.payload.numbers.length}개`);
        setCells(Object.fromEntries(ev.payload.numbers.map((n) => [n, 'pool' as CellState])));
      }
      if (ev.type === 'combinations') showResult(ev.payload);
      if (ev.type === 'done' || ev.type === 'error') {
        setActiveRequest(null);
        void loadUsage();
      }
    });
  }, [showResult, loadUsage]);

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
      pool.length > 0 && proposal && pool.join(',') !== proposal.numbers.join(',')
        ? `[사용자가 번호판을 수정함 — 풀: ${pool.join(', ')}${fixed.length ? ` / 고정: ${fixed.join(', ')}` : ''}]\n`
        : '';
    await ipc.aiChat(requestId, boardNote + msg, conversationId);
    // 스트림이 이벤트 없이 끝난 경우 정리
    setMessages((prev) => prev.map((m) => (m.id === requestId && m.pending ? { ...m, pending: false } : m)));
    if (activeRef.current === requestId) setActiveRequest(null);
  };

  const stop = () => {
    if (activeRequest) void ipc.aiCancel(activeRequest);
    setMessages((prev) => prev.map((m) => (m.id === activeRequest ? { ...m, pending: false, error: '중단했습니다.' } : m)));
    setActiveRequest(null);
  };

  const newConversation = () => {
    if (activeRequest) stop();
    setMessages([]);
    setConversationId(null);
  };

  const toggleCell = (n: number) => {
    setCells((prev) => {
      const cur = prev[n] ?? 'none';
      const next: CellState = cur === 'none' ? 'pool' : cur === 'pool' ? 'fixed' : 'none';
      return { ...prev, [n]: next };
    });
  };

  const generate = async () => {
    setGenError('');
    const n = Number(count);
    if (pool.length < 6) return setGenError('번호판에서 6개 이상 골라 주세요.');
    if (!Number.isInteger(n) || n < 1 || n > 50) return setGenError('조합 수는 1~50 사이로 입력해 주세요.');
    setGenerating(true);
    const r = await ipc.winspotGenerate({ pool, fixed, count: n, positionRules: rulesFor(ruleMode, oddeven) });
    setGenerating(false);
    if (r.ok) showResult(r.data);
    else setGenError(r.error);
  };

  const addToPrint = async () => {
    if (!result) return;
    const groups = result.combinations.filter((_, i) => checked.has(i)).map((c) => c.numbers);
    if (groups.length === 0) return;
    await ipc.addToPrintList(groups);
    // 복기용 기록: 실패해도 인쇄 목록 추가는 이미 끝났으므로 안내만 한다
    const rec = await ipc.winspotRecordPicks({ inning, label: pickNote || null, pool, combos: groups });
    setAddedMsg(
      `${groups.length}개 조합을 인쇄 목록에 추가했습니다.` +
        (rec.ok ? ` (${rec.data.inning}회 복기 기록에 저장)` : ` 복기 기록 저장은 실패했습니다: ${rec.error}`),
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
      className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-[10px] text-muted-foreground hover:bg-muted hover:text-foreground"
      title="클립보드에 복사"
    >
      {copiedKey === k ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
      {copiedKey === k ? '복사됨' : (label ?? '복사')}
    </button>
  );

  return (
    <div className="grid h-full min-h-0 grid-cols-[1fr_360px]">
      {/* ── 대화 ── */}
      <div className="flex min-h-0 flex-col border-r">
        <div ref={listRef} className="flex-1 space-y-3 overflow-auto p-4">
          {messages.length === 0 && (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <Sparkles className="h-6 w-6 text-indigo-500" />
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
                    className="rounded-full border px-3 py-1 text-xs hover:bg-muted"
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
                <div className="max-w-[80%] select-text whitespace-pre-wrap rounded-lg bg-indigo-600 px-3 py-2 text-[13px] text-white">
                  {m.text}
                </div>
              </div>
            ) : (
              <div key={m.id} className="max-w-[92%] space-y-1.5">
                {m.tools.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {m.tools.map((t, i) => (
                      <span key={i} className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        <Check className="h-2.5 w-2.5" />
                        {t}
                      </span>
                    ))}
                  </div>
                )}
                {m.text && (
                  <div className="select-text rounded-lg border bg-background px-3 py-2">
                    <RichText text={m.text} />
                  </div>
                )}
                {m.pending && (
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    {m.tools.length ? `${m.tools[m.tools.length - 1]} 중…` : '분석 중…'}
                  </div>
                )}
                {m.error && <p className="text-xs text-destructive">{m.error}</p>}
                {(m.usage || (!m.pending && m.text)) && (
                  <div className="flex items-center gap-2">
                    {!m.pending && m.text && <CopyButton k={m.id} text={m.text} />}
                    {m.usage && (
                      <span className="text-[10px] text-muted-foreground">
                        토큰 입력 {m.usage.inputTokens.toLocaleString()} · 캐시 {m.usage.cacheReadTokens.toLocaleString()} · 출력{' '}
                        {m.usage.outputTokens.toLocaleString()}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ),
          )}
        </div>

        <form
          className="border-t bg-background p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          {/* 카카오톡처럼 입력란 하나 안에 도구 버튼과 전송 버튼을 함께 둔다 */}
          <div className="flex flex-col rounded-2xl border bg-muted/30 transition-colors focus-within:border-indigo-500 focus-within:bg-background">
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
              className="max-h-40 min-h-[40px] w-full resize-none bg-transparent px-4 pt-3 text-[13px] leading-relaxed outline-none placeholder:text-muted-foreground/70"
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
                {copiedKey === '__all' ? <Check className="h-4 w-4 text-emerald-600" /> : <ClipboardCopy className="h-4 w-4" />}
              </button>
              {copiedKey === '__all' && <span className="text-[10px] text-emerald-600">대화를 복사했습니다</span>}
              {busy ? (
                <button
                  type="button"
                  onClick={stop}
                  title="중단"
                  className="ml-auto flex h-8 items-center gap-1 rounded-full bg-muted px-3 text-xs font-medium hover:bg-muted/70"
                >
                  <Square className="h-3 w-3 fill-current" />
                  중단
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  title="전송 (Enter)"
                  className="ml-auto flex h-8 items-center gap-1 rounded-full bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:bg-muted disabled:text-muted-foreground"
                >
                  <Send className="h-3.5 w-3.5" />
                  전송
                </button>
              )}
            </div>
          </div>
          {usage && (
            <p className="mt-1.5 px-2 text-[10px] text-muted-foreground" title={usage.note}>
              {usage.month.replace('-', '년 ')}월 AI 사용: 대화 {usage.chat.turns}회 · 브리핑 {usage.briefing.count}회 · 약{' '}
              {usage.totalKrw.toLocaleString()}원 (${usage.totalUsd.toFixed(2)}, 추정)
            </p>
          )}
        </form>
      </div>

      {/* ── 번호판 · 조합 ── */}
      <aside className="flex min-h-0 flex-col overflow-auto bg-background p-4">
        <div className="mb-2 flex items-baseline justify-between">
          <h3 className="text-sm font-bold">번호판</h3>
          <span className="text-[11px] text-muted-foreground">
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
            setProposal({ numbers: picked.numbers, reasons: picked.reasons, replaced: [] });
            setCells(Object.fromEntries(picked.numbers.map((n) => [n, 'pool' as CellState])));
            setPickNote(`${label} → ${picked.numbers.length}개`);
          }}
        />
        {pickNote && <p className="mb-1.5 text-[10px] text-indigo-600">{pickNote}</p>}
        <div className="grid grid-cols-9 gap-1">
          {Array.from({ length: 45 }, (_, i) => i + 1).map((n) => {
            const st = cells[n] ?? 'none';
            return (
              <button
                key={n}
                type="button"
                onClick={() => toggleCell(n)}
                title={reasonOf.get(n) ?? undefined}
                className={cn(
                  'relative flex h-8 items-center justify-center rounded text-xs font-semibold tabular-nums',
                  st === 'none' && 'bg-muted text-muted-foreground hover:bg-muted/70',
                  st !== 'none' && ballClass(n),
                  st === 'fixed' && 'ring-2 ring-offset-1 ring-indigo-600',
                )}
              >
                {n}
              </button>
            );
          })}
        </div>
        <p className="mt-1.5 text-[10px] text-muted-foreground">
          클릭: 풀에 넣기 → 고정 → 빼기. AI 가 제안한 번호에 마우스를 올리면 근거가 보입니다.
        </p>
        {pool.length > 0 && (
          <button type="button" className="mt-1 self-start text-[10px] text-muted-foreground underline" onClick={() => setCells({})}>
            번호판 비우기
          </button>
        )}

        {proposal && proposal.replaced.length > 0 && (
          <div className="mt-3 rounded border bg-muted/40 p-2 text-[11px]">
            <b>AI 교체</b>
            {proposal.replaced.map((r, i) => (
              <div key={i}>
                {r.removed} → {r.added}: {r.reason}
              </div>
            ))}
          </div>
        )}

        <div className="mt-4 space-y-2 border-t pt-3">
          <h3 className="text-sm font-bold">조합 생성</h3>
          <div className="flex items-center gap-2 text-xs">
            <span className="w-16 text-muted-foreground">조합 수</span>
            <Input value={count} onChange={(e) => setCount(e.target.value)} className="h-7 w-16 text-xs" />
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="w-16 text-muted-foreground">홀짝추세</span>
            {(
              [
                ['off', '안 씀'],
                ['oddeven', '홀짝만'],
                ['full', '홀짝+저고'],
              ] as [RuleMode, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setRuleMode(k)}
                disabled={k !== 'off' && !oddeven}
                className={cn(
                  'rounded border px-2 py-0.5 text-[11px]',
                  ruleMode === k ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {oddeven && ruleMode !== 'off' && (
            <p className="text-[10px] text-muted-foreground">
              적용 패턴: {rulesFor(ruleMode, oddeven)?.join(' · ')}
            </p>
          )}
          <Button size="sm" className="h-8 w-full gap-1.5" onClick={() => void generate()} disabled={generating || pool.length < 6}>
            {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
            번호판으로 조합 만들기
          </Button>
          {genError && <p className="text-xs text-destructive">{genError}</p>}
        </div>

        {result && (
          <div className="mt-4 space-y-2 border-t pt-3">
            <div className="flex items-baseline justify-between">
              <h3 className="text-sm font-bold">생성 결과</h3>
              <span className="text-[11px] text-muted-foreground">
                {result.totalCombinations.toLocaleString()}개 중 {result.passedCount.toLocaleString()}개 통과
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
            {result.combinations.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                조건을 통과한 조합이 없습니다. 홀짝추세를 완화하거나 풀을 늘려 보세요.
              </p>
            ) : (
              <div className="space-y-1">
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
                    <div className="flex gap-0.5">
                      {c.numbers.map((n) => (
                        <span key={n} className={cn('flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold', ballClass(n))}>
                          {n}
                        </span>
                      ))}
                    </div>
                    <span className="ml-auto text-[10px] tabular-nums text-muted-foreground">
                      합 {c.sum} · AC {c.ac} · {c.oddEven.odd}:{c.oddEven.even}
                    </span>
                  </label>
                ))}
              </div>
            )}
            {Object.keys(result.blockedBy).length > 0 && (
              <p className="text-[10px] text-muted-foreground">
                차단: {Object.entries(result.blockedBy).map(([k, v]) => `${k} ${v.toLocaleString()}`).join(' · ')}
              </p>
            )}
            {result.combinations.length > 0 && (
              <div className="flex gap-2">
                <Button size="sm" className="h-8 flex-1 gap-1.5" onClick={() => void addToPrint()} disabled={checked.size === 0}>
                  인쇄 목록에 추가 ({checked.size})
                </Button>
                <Button size="sm" variant="ghost" className="h-8" onClick={() => setResult(null)} title="결과 지우기">
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
            {addedMsg && <p className="text-xs text-emerald-600">{addedMsg}</p>}
          </div>
        )}
      </aside>
    </div>
  );
}
