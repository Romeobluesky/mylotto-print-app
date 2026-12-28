import { useState } from 'react';
import { MessageSquarePlus, PanelLeftClose, PanelLeftOpen, Trash2 } from 'lucide-react';
import type { WinspotConversationSummary } from '@shared/index';
import { TitleIcon } from '@/components/title-icon';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { cn } from '@/lib/utils';
import { ScrollRing } from './ScrollRing';

const iconButton =
  'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const two = (n: number) => String(n).padStart(2, '0');
function formatTime(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** AI 비서 왼쪽의 지난 대화 목록. 접으면 버튼만 있는 좁은 줄이 남는다 */
export function ConversationSidebar({
  items,
  currentId,
  open,
  busy,
  error,
  onToggle,
  onNew,
  onSelect,
  onDelete,
}: {
  items: WinspotConversationSummary[];
  currentId: string | null;
  open: boolean;
  /** 답변을 받는 중. 다른 대화로 옮기거나 지우면 답변을 잃으므로 막는다 */
  busy: boolean;
  error: string;
  onToggle: () => void;
  onNew: () => void;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const [deleting, setDeleting] = useState<WinspotConversationSummary | null>(null);
  const busyHint = '답변이 끝나거나 중단한 뒤에 할 수 있습니다';

  if (!open) {
    return (
      <nav aria-label="대화 목록" className="flex flex-col items-center gap-1 border-r bg-card py-3">
        <button type="button" onClick={onToggle} title="대화 목록 펼치기" aria-label="대화 목록 펼치기" aria-expanded={false} className={iconButton}>
          <PanelLeftOpen className="h-4 w-4" />
        </button>
        <button type="button" onClick={onNew} title="새 대화" aria-label="새 대화" className={iconButton}>
          <MessageSquarePlus className="h-4 w-4" />
        </button>
      </nav>
    );
  }

  return (
    <nav aria-label="대화 목록" className="flex min-h-0 min-w-0 flex-col border-r bg-card">
      <div className="flex items-center gap-1 py-3 pl-4 pr-2">
        <h3 className="mr-auto text-[15px] font-semibold">
          <TitleIcon name="chat" />
          대화 목록
        </h3>
        <button type="button" onClick={onNew} title="새 대화" aria-label="새 대화" className={iconButton}>
          <MessageSquarePlus className="h-4 w-4" />
        </button>
        <button type="button" onClick={onToggle} title="대화 목록 숨기기" aria-label="대화 목록 숨기기" aria-expanded className={iconButton}>
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>
      {error && <p className="px-4 pb-2 text-xs text-destructive">{error}</p>}
      <ScrollRing className="flex-1" contentClassName="space-y-0.5 px-2 pb-3">
        {items.length === 0 && <p className="px-2 py-1 text-xs text-muted-foreground">대화를 시작하면 여기에 저장됩니다.</p>}
        {items.map((c) => {
          const current = c.id === currentId;
          return (
            <div key={c.id} className={cn('group relative rounded-lg transition-colors', current ? 'bg-muted' : 'hover:bg-muted/60')}>
              <button
                type="button"
                onClick={() => onSelect(c.id)}
                disabled={busy && !current}
                aria-current={current ? 'true' : undefined}
                title={busy && !current ? busyHint : c.title}
                className="block w-full rounded-lg py-2 pl-2.5 pr-9 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <span className={cn('line-clamp-2 text-[13px] leading-snug', current && 'font-semibold')}>{c.title}</span>
                <span className="mt-0.5 block truncate text-[11px] tabular-nums text-muted-foreground">
                  {c.inning !== undefined && <span className="font-semibold text-foreground/80">{c.inning}회 · </span>}
                  {formatTime(c.updatedAt)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setDeleting(c)}
                disabled={busy}
                title={busy ? busyHint : '대화 삭제'}
                aria-label={`${c.title} 삭제`}
                className={cn(
                  'absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-opacity hover:bg-background hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none',
                  current && !busy ? 'opacity-100' : 'opacity-0 group-hover:opacity-100',
                  busy && 'group-hover:opacity-40',
                )}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </ScrollRing>
      <ConfirmDialog
        content={
          deleting && {
            icon: Trash2,
            title: '대화를 삭제할까요?',
            description: `"${deleting.title}" 대화가 지워지며 되돌릴 수 없습니다.`,
            confirmLabel: '삭제',
            danger: true,
          }
        }
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) onDelete(deleting.id);
          setDeleting(null);
        }}
      />
    </nav>
  );
}
