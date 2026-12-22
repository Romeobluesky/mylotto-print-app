import { useRef } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

export interface ConfirmContent {
  icon: LucideIcon;
  title: string;
  description: string;
  confirmLabel: string;
  /** 되돌릴 수 없는 작업이면 true: 빨간 버튼, 처음 초점은 취소 */
  danger?: boolean;
  /** 고를 것이 없는 알림이면 true: 취소 버튼 없이 확인만 보인다 */
  alert?: boolean;
}

/**
 * 앱 공통 확인 모달 (window.confirm 대신 사용). content 가 null 이면 닫힌다.
 * 가운데 정렬에 translate 를 쓰지 않는다: 등장 애니메이션이 transform 을 덮어써 오른쪽 아래에서 날아오게 된다.
 * body 에 그려지므로 색 토큰을 쓰려면 .winspot 을 직접 붙여야 한다.
 */
export function ConfirmDialog({
  content,
  onCancel,
  onConfirm,
}: {
  content: ConfirmContent | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  // 닫히는 애니메이션 동안에도 내용이 비지 않도록 마지막 내용을 남겨 둔다
  const last = useRef<ConfirmContent | null>(null);
  if (content) last.current = content;
  const c = content ?? last.current;

  return (
    <Dialog open={content !== null} onOpenChange={(o) => !o && onCancel()}>
      <DialogPortal>
        <DialogOverlay className="bg-black/60 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (c?.danger ? cancelRef : confirmRef).current?.focus();
          }}
          className="winspot fixed inset-0 z-50 m-auto h-fit w-[calc(100%-2rem)] max-w-[380px] rounded-2xl border bg-card p-6 text-center text-foreground shadow-2xl shadow-black/60 duration-150 focus:outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
        >
          {c && (
            <>
              <div
                className={cn(
                  'mx-auto flex h-12 w-12 items-center justify-center rounded-full',
                  c.danger ? 'bg-destructive/15 text-destructive' : 'bg-primary/20 text-indigo-300',
                )}
              >
                <c.icon className="h-6 w-6" aria-hidden />
              </div>
              <DialogTitle className="mt-4 text-lg leading-snug">{c.title}</DialogTitle>
              <DialogDescription className="mt-1.5 leading-relaxed [text-wrap:balance]">{c.description}</DialogDescription>
              <div className={cn('mt-6 grid gap-2', !c.alert && 'grid-cols-2')}>
                {!c.alert && (
                  <Button ref={cancelRef} variant="secondary" className="rounded-lg" onClick={onCancel}>
                    취소
                  </Button>
                )}
                <Button
                  ref={confirmRef}
                  variant={c.danger ? 'destructive' : 'default'}
                  className="rounded-lg"
                  onClick={onConfirm}
                >
                  {c.confirmLabel}
                </Button>
              </div>
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}
