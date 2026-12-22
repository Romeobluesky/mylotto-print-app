import { useCallback, useEffect, useState } from 'react';
import { Coins } from 'lucide-react';
import type { WinspotUsage } from '@shared/index';
import { ipc } from '@/ipc/client';

const EVENT = 'winspot:usage-changed';

/** AI 를 쓴 뒤에 부르면 상단 비용 표시가 새로 고쳐진다 */
export function notifyUsageChanged(): void {
  window.dispatchEvent(new Event(EVENT));
}

/** 상단 메뉴: 이번 달 AI 비용(추정). 마우스를 올리거나 포커스하면 항목별 금액을 보여 준다 */
export function UsageBadge({ refreshKey }: { refreshKey: string }) {
  const [usage, setUsage] = useState<WinspotUsage | null>(null);

  const load = useCallback(async () => {
    const r = await ipc.winspotGet<WinspotUsage>('/api/app/usage');
    if (r.ok) setUsage(r.data);
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);
  useEffect(() => {
    const onChange = () => void load();
    window.addEventListener(EVENT, onChange);
    return () => window.removeEventListener(EVENT, onChange);
  }, [load]);

  if (!usage) return null;
  const won = (usd: number) => `${Math.round(usd * usage.krwPerUsd).toLocaleString()}원`;
  const rows = [
    { label: 'AI 대화', count: usage.chat.turns, usd: usage.chat.costUsd },
    { label: '회차 브리핑', count: usage.briefing.count, usd: usage.briefing.costUsd },
    ...(usage.deep ? [{ label: '심층 분석', count: usage.deep.count, usd: usage.deep.costUsd }] : []),
  ];

  return (
    <div className="group relative">
      <button
        type="button"
        aria-describedby="usage-detail"
        aria-label={`이번 달 AI 비용 ${usage.totalKrw.toLocaleString()}원`}
        className="flex h-9 items-center gap-2 whitespace-nowrap rounded-lg px-2.5 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Coins className="h-4 w-4" aria-hidden />
        <span className="hidden xl:inline">이번 달 AI</span> <b className="font-semibold tabular-nums text-foreground">{usage.totalKrw.toLocaleString()}원</b>
      </button>
      <div
        id="usage-detail"
        role="tooltip"
        className="invisible absolute right-0 top-full z-50 mt-1 w-64 rounded-xl border bg-card p-4 text-[13px] opacity-0 shadow-xl shadow-black/40 transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
      >
        <dl className="space-y-2">
          {rows.map((r) => (
            <div key={r.label} className="flex items-baseline">
              <dt>
                {r.label} <span className="tabular-nums text-muted-foreground">{r.count}회</span>
              </dt>
              <dd className="ml-auto tabular-nums">{won(r.usd)}</dd>
            </div>
          ))}
          <div className="flex items-baseline border-t pt-2 font-semibold">
            <dt>합계</dt>
            <dd className="ml-auto tabular-nums">
              {usage.totalKrw.toLocaleString()}원 <span className="font-normal text-muted-foreground">(${usage.totalUsd.toFixed(2)})</span>
            </dd>
          </div>
        </dl>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">1달러 = {usage.krwPerUsd.toLocaleString()}원으로 계산한 추정치입니다.</p>
      </div>
    </div>
  );
}
