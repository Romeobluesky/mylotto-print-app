import { useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { WinspotCategoryReview } from '@shared/index';
import { ipc } from '@/ipc/client';
import { TitleIcon, type TitleIconName } from '@/components/title-icon';
import { cn } from '@/lib/utils';
import { Cell, DataTable, RowHead } from './analysis/ui';

/**
 * 카테고리별 성적
 * 심층 분석이 쓰는 규칙을 최근 100회에 그대로 적용한 결과를 무작위 기대값과 비교한다.
 * 막대는 기대값과의 차이(표준오차 배수). 띠 안에 있으면 우연으로 설명되는 차이다.
 */

type Row = WinspotCategoryReview['rows'][number];

/** 서버 판정선(표준오차의 3배)이 띠의 끝에 오도록 맞춘다 */
const CHANCE_Z = 3;
const SCALE_Z = 4.5;
const pos = (z: number) => 50 + (Math.max(-SCALE_Z, Math.min(SCALE_Z, z)) / SCALE_Z) * 50;

function DeviationBar({ r }: { r: Row }) {
  const x = pos(r.z);
  return (
    <div className="relative h-5" aria-hidden="true">
      <div className="absolute inset-y-1 rounded bg-muted/60" style={{ left: `${pos(-CHANCE_Z)}%`, right: `${100 - pos(CHANCE_Z)}%` }} />
      <div
        className={cn(
          'absolute inset-y-[7px] rounded-sm',
          r.verdict === 'chance' ? 'bg-muted-foreground' : r.verdict === 'above' ? 'bg-emerald-400' : 'bg-rose-400',
        )}
        style={{ left: `${Math.min(50, x)}%`, width: `${Math.abs(x - 50)}%` }}
      />
      <div className="absolute inset-y-0 left-1/2 w-px bg-foreground/50" />
    </div>
  );
}

function Rows({ icon, title, note, rows, unit }: { icon: TitleIconName; title: string; note: string; rows: Row[]; unit: string }) {
  return (
    <div>
      <h3 className="text-sm font-medium">
        <TitleIcon name={icon} />
        {title}
      </h3>
      <p className="mb-2 mt-0.5 text-xs text-muted-foreground">{note}</p>
      <DataTable head={['항목', '기대와의 차이', '실제', '기대']}>
        {rows.map((r) => (
          <tr
            key={r.id}
            title={`${r.rounds}회차 기준${r.avgSize !== null ? ` · 평균 ${r.avgSize}개 번호` : ''} · 표준오차의 ${r.z}배 차이`}
          >
            <RowHead className={cn('w-auto whitespace-normal', r.verdict === 'chance' && 'font-normal')}>{r.label}</RowHead>
            <Cell className="w-[150px] py-1">
              <DeviationBar r={r} />
            </Cell>
            <Cell className="w-px whitespace-nowrap tabular-nums">
              {r.actual}
              {unit}
            </Cell>
            <Cell className="w-px whitespace-nowrap tabular-nums text-muted-foreground">
              {r.expected}
              {unit}
            </Cell>
          </tr>
        ))}
      </DataTable>
    </div>
  );
}

export function CategoryReviewCard() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<WinspotCategoryReview | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    void ipc.winspotGet<WinspotCategoryReview>('/api/app/category-review').then((r) => {
      if (!alive) return;
      if (r.ok) setData(r.data);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, []);

  const odd = data?.rows.filter((r) => r.verdict !== 'chance') ?? [];
  const summary = !data
    ? '계산 중…'
    : odd.length === 0
      ? `최근 ${data.rounds}회에서 우연을 벗어난 항목이 없습니다`
      : `최근 ${data.rounds}회에서 우연을 벗어난 항목: ${odd.map((r) => r.label).join(', ')}`;

  return (
    <section className="rounded-xl border bg-card">
      <button
        type="button"
        className="flex w-full items-center gap-3 rounded-xl px-5 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <h2 className="shrink-0 text-[15px] font-semibold">
          <TitleIcon name="category" />
          카테고리별 성적
        </h2>
        <span className={cn('text-[13px]', error ? 'text-destructive' : 'text-muted-foreground')}>{error || summary}</span>
        <ChevronDown className={cn('ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && data && (
        <div className="space-y-4 px-5 pb-5">
          <div className="grid grid-cols-2 items-start gap-5">
            <Rows
              icon="numbers"
              title="번호 카테고리"
              note="그 카테고리 번호 중 실제로 나온 개수 / 무작위 기대"
              rows={data.rows.filter((r) => r.type === 'numbers')}
              unit="개"
            />
            <Rows
              icon="range"
              title="조합 카테고리"
              note="추천 범위 안에 당첨번호가 들어온 비율 / 무작위 기대"
              rows={data.rows.filter((r) => r.type === 'range')}
              unit="%"
            />
          </div>
          <p className="border-t pt-3 text-xs leading-relaxed text-muted-foreground">
            {data.fromNo}~{data.latestNo}회 기준. 가운데 선이 무작위 기대값이고, 막대가 회색 띠 안에 있으면 우연으로 설명되는 차이입니다. 지난 성적이 다음 회차를
            보장하지 않습니다.
          </p>
        </div>
      )}
    </section>
  );
}
