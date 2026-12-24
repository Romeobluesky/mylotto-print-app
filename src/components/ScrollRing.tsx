import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { cn } from '@/lib/utils';

const RADIUS = 21;
const LENGTH = 2 * Math.PI * RADIUS;

/**
 * 스크롤바를 숨긴 스크롤 영역. 내용이 넘치면 오른쪽 아래에 원형 버튼이 나오고,
 * 내린 만큼 테두리 색이 차오른다. 화살표는 스크롤하는 방향을 따른다:
 * 내려가는 동안 ↓(한 화면 아래로), 맨 아래에 닿거나 올라가는 동안 ↑(맨 위로).
 */
export function ScrollRing({
  className,
  contentClassName,
  scrollRef,
  children,
}: {
  className?: string;
  contentClassName?: string;
  /** 밖에서 스크롤 위치를 옮겨야 할 때 */
  scrollRef?: React.RefObject<HTMLDivElement>;
  children: React.ReactNode;
}) {
  const ownRef = useRef<HTMLDivElement>(null);
  const ref = scrollRef ?? ownRef;
  const contentRef = useRef<HTMLDivElement>(null);
  /** 0~1. 넘치지 않으면 null */
  const [progress, setProgress] = useState<number | null>(null);
  const [down, setDown] = useState(true);
  const lastTop = useRef(0);

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollHeight - el.clientHeight;
    // 아래에 덧붙인 여백은 빼고, 내용만으로 넘치는지 본다
    const overflows = (contentRef.current?.offsetHeight ?? 0) - el.clientHeight > 8;
    setProgress(overflows ? Math.min(1, Math.max(0, el.scrollTop / max)) : null);
    const top = el.scrollTop;
    if (top < 8) setDown(true);
    else if (max - top < 8) setDown(false);
    else if (top !== lastTop.current) setDown(top > lastTop.current);
    lastTop.current = top;
  }, [ref]);

  // 창 크기나 내용이 바뀌면 다시 잰다
  useEffect(() => {
    const observer = new ResizeObserver(measure);
    if (ref.current) observer.observe(ref.current);
    if (contentRef.current) observer.observe(contentRef.current);
    measure();
    return () => observer.disconnect();
  }, [measure, ref]);

  const move = () => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ top: down ? el.scrollTop + el.clientHeight * 0.85 : 0, behavior: reduce ? 'auto' : 'smooth' });
  };
  const label = down ? '아래로' : '맨 위로';
  const Arrow = down ? ArrowDown : ArrowUp;

  return (
    <div className={cn('relative min-h-0', className)}>
      <div ref={ref} onScroll={measure} className="no-scrollbar absolute inset-0 overflow-auto">
        {/* 넘칠 때는 맨 끝 내용이 버튼에 가리지 않게 자리를 비워 둔다 */}
        <div ref={contentRef} className={contentClassName}>
          {children}
        </div>
        {progress !== null && <div aria-hidden className="h-14" />}
      </div>
      {progress !== null && (
        <button
          type="button"
          onClick={move}
          title={label}
          aria-label={label}
          className="absolute bottom-4 right-4 z-10 flex h-12 w-12 items-center justify-center rounded-full bg-secondary text-foreground shadow-lg shadow-black/40 transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90" fill="none" strokeWidth={3} aria-hidden>
            <circle cx={24} cy={24} r={RADIUS} className="stroke-muted-foreground/25" />
            <circle
              cx={24}
              cy={24}
              r={RADIUS}
              className="stroke-primary"
              strokeDasharray={LENGTH}
              strokeDashoffset={LENGTH * (1 - progress)}
            />
          </svg>
          <Arrow className="h-5 w-5" aria-hidden />
        </button>
      )}
    </div>
  );
}
