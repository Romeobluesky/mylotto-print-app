import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

/**
 * 번호 강조: 원형 번호를 클릭하면 같은 화면의 같은 번호를 모두 눈에 띄게 한다.
 * 한 번에 한 번호만 강조하고, 다시 클릭하거나 Esc 를 누르거나 탭(scope)을 바꾸면 풀린다.
 */

interface NumberFocus {
  focused: number | null;
  toggle: (n: number) => void;
}

const NumberFocusContext = createContext<NumberFocus>({ focused: null, toggle: () => {} });

export const useNumberFocus = () => useContext(NumberFocusContext);

export function NumberFocusProvider({ scope, children }: { scope: string; children: React.ReactNode }) {
  const [state, setState] = useState<{ scope: string; num: number } | null>(null);
  const focused = state?.scope === scope ? state.num : null;

  const toggle = useCallback(
    (n: number) => setState((s) => (s?.scope === scope && s.num === n ? null : { scope, num: n })),
    [scope],
  );

  // 탭을 떠나면 강조를 지운다 (돌아왔을 때 남아 있지 않게)
  useEffect(() => () => setState(null), [scope]);

  useEffect(() => {
    if (focused === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) setState(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [focused]);

  const value = useMemo(() => ({ focused, toggle }), [focused, toggle]);
  return <NumberFocusContext.Provider value={value}>{children}</NumberFocusContext.Provider>;
}

/**
 * 강조된 번호의 모양: 흰 테두리 + 바깥 테두리 + 굵은 글자. 바깥 테두리 색은 쓰는 쪽에서 정한다.
 * 테두리가 사방 4px 나가므로 번호 간격은 6px 이상, 적중처럼 옆 번호에도 테두리가 있으면 8px 이상 둔다. 크기는 키우지 않는다
 */
export const FOCUS_CLASS = 'relative z-10 font-black ring-2 ring-offset-2 ring-offset-white';
