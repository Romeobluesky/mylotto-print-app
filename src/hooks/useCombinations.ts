import { useCallback, useMemo, useState } from 'react';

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
const nextBatch = () => `b_${Date.now()}_${++_seq}`;

export function useCombinations() {
  const [items, setItems] = useState<CombinationItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  /** 목록 끝에 새 묶음으로 추가 (5개씩 새 번호 그룹) */
  const addMany = useCallback((groups: number[][], source: CombinationSource = 'file') => {
    const batch = nextBatch();
    setItems((prev) => [...prev, ...groups.map((numbers) => ({ id: nextId(), numbers, source, batch }))]);
  }, []);

  const replaceAll = useCallback((groups: number[][]) => {
    const batch = nextBatch();
    setItems(groups.map((numbers) => ({ id: nextId(), numbers, source: 'file' as const, batch })));
    setSelectedIds(new Set());
  }, []);

  const prependManual = useCallback((groups: number[][]) => {
    setItems((prev) => [
      ...groups.map((numbers) => ({ id: nextId(), numbers, source: 'manual' as const, batch: 'manual' })),
      ...prev,
    ]);
  }, []);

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
  }, [selectedIds]);

  const removeAll = useCallback(() => {
    setItems([]);
    setSelectedIds(new Set());
  }, []);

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
    replaceAll,
    prependManual,
    toggle,
    setSelected,
    selectAll,
    clearSelection,
    removeSelected,
    removeAll,
  };
}
