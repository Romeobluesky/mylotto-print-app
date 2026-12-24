import { useCallback, useMemo, useRef, useState } from 'react';

export type CombinationSource = 'file' | 'manual' | 'ai';

export interface CombinationItem {
  id: string;
  numbers: number[];
  source: CombinationSource;
  /** 같이 들어온 묶음. 번호 그룹(5개씩)은 묶음마다 새로 시작한다 */
  batch: string;
}

let _seq = 0;
const nextId = () => `c_${Date.now()}_${++_seq}`;
/** 순서가 달라도 같은 번호면 같은 조합 */
const keyOf = (numbers: number[]) => [...numbers].sort((a, b) => a - b).join(',');
const nextBatch = () => `b_${Date.now()}_${++_seq}`;

export function useCombinations() {
  const [items, setItemsState] = useState<CombinationItem[]>([]);
  /** 연달아 추가해도 중복 검사가 최신 목록을 보도록 상태와 함께 갱신한다 */
  const itemsRef = useRef<CombinationItem[]>([]);
  const setItems = useCallback((update: (prev: CombinationItem[]) => CombinationItem[]) => {
    itemsRef.current = update(itemsRef.current);
    setItemsState(itemsRef.current);
  }, []);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  /**
   * 목록 끝에 새 묶음으로 추가 (5개씩 새 번호 그룹). 이미 목록에 있는 조합은 빼고, 실제로 추가한 개수를 돌려준다.
   * 반자동(6개 미만)은 나머지 번호가 게임마다 다르게 채워지므로 같은 번호라도 빼지 않는다.
   * 파일 안에서 같은 줄이 되풀이되는 것은 일부러 여러 장 사는 경우이므로 그대로 둔다.
   */
  const addMany = useCallback((groups: number[][], source: CombinationSource): number => {
    const seen = new Set(itemsRef.current.map((it) => keyOf(it.numbers)));
    const fresh = groups.filter((numbers) => {
      if (numbers.length < 6) return true;
      const key = keyOf(numbers);
      if (seen.has(key)) return false;
      if (source === 'ai') seen.add(key);
      return true;
    });
    if (fresh.length > 0) {
      const batch = nextBatch();
      setItems((prev) => [...prev, ...fresh.map((numbers) => ({ id: nextId(), numbers, source, batch }))]);
    }
    return fresh.length;
  }, [setItems]);

  const prependManual = useCallback((groups: number[][]) => {
    setItems((prev) => [
      ...groups.map((numbers) => ({ id: nextId(), numbers, source: 'manual' as const, batch: 'manual' })),
      ...prev,
    ]);
  }, [setItems]);

  const toggle = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const setSelected = useCallback((ids: string[], checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);

  const removeSelected = useCallback(() => {
    setItems((prev) => prev.filter((it) => !selectedIds.has(it.id)));
    setSelectedIds(new Set());
  }, [selectedIds, setItems]);

  const removeAll = useCallback(() => {
    setItems(() => []);
    setSelectedIds(new Set());
  }, [setItems]);

  const selectAll = useCallback(() => {
    setSelectedIds(new Set(items.map((it) => it.id)));
  }, [items]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const numbersOnly = useMemo(() => items.map((it) => it.numbers), [items]);
  const selectedNumbers = useMemo(
    () => items.filter((it) => selectedIds.has(it.id)).map((it) => it.numbers),
    [items, selectedIds],
  );
  const allSelected = items.length > 0 && selectedIds.size === items.length;

  return {
    items,
    selectedIds,
    numbersOnly,
    selectedNumbers,
    allSelected,
    addMany,
    prependManual,
    toggle,
    setSelected,
    selectAll,
    clearSelection,
    removeSelected,
    removeAll,
  };
}
