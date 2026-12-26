import { useEffect, useState } from 'react';
import { CopyCheck, Trash2 } from 'lucide-react';
import { TitleIcon } from '@/components/title-icon';
import { ButtonPanel } from './ButtonPanel';
import { CombinationList } from './CombinationList';
import { ConfirmDialog, type ConfirmContent } from '@/components/ui/confirm-dialog';
import { useCombinations } from '@/hooks/useCombinations';
import { useSettings } from '@/hooks/useSettings';
import { ipc } from '@/ipc/client';
import type { PrintListRequest } from '@shared/index';

type ConfirmKind = 'selected' | 'all';

/** 상태 표시줄 문구: 중복이라 뺀 개수를 함께 알린다 */
function addedMessage(what: string, total: number, added: number): string {
  if (total === 0) return `${what}이 없습니다`;
  if (added === 0) return `${what} ${total}건이 모두 이미 목록에 있습니다`;
  return `${what} ${added}건 추가` + (added < total ? ` (중복 ${total - added}건 제외)` : '');
}

function duplicateNotice(total: number, added: number): ConfirmContent {
  return {
    icon: CopyCheck,
    title: `중복된 조합이 ${total - added}개 있습니다`,
    description:
      added === 0
        ? '모두 이미 인쇄 목록에 있어서 추가하지 않았습니다.'
        : `이미 인쇄 목록에 있는 조합은 빼고, 새 조합 ${added}개만 추가했습니다.`,
    confirmLabel: '확인',
    alert: true,
  };
}

export function MainWindow() {
  const {
    items,
    selectedIds,
    selectedNumbers,
    allSelected,
    prependManual,
    addMany,
    toggle,
    setSelected,
    selectAll,
    clearSelection,
    removeSelected,
    removeAll,
  } = useCombinations();
  const { settings, loaded } = useSettings();
  const [printing, setPrinting] = useState(false);
  const [status, setStatus] = useState<string>('준비됨');
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [confirmKind, setConfirmKind] = useState<ConfirmKind | null>(null);
  const [notice, setNotice] = useState<ConfirmContent | null>(null);

  useEffect(() => {
    const off = ipc.onManualInputSubmit((groups) => {
      if (!groups || groups.length === 0) return;
      prependManual(groups);
      setStatus(`수동 입력 ${groups.length}건 추가`);
    });
    return off;
  }, [prependManual]);

  useEffect(() => {
    const add = ({ id, groups }: PrintListRequest) => {
      const added = addMany(groups, 'ai');
      setStatus(addedMessage('WinSpot AI 조합', groups.length, added));
      if (added < groups.length) setNotice(duplicateNotice(groups.length, added));
      ipc.reportPrintListAdded(id, added);
    };
    const off = ipc.onPrintListAdd(add);
    // 창이 열리기 전에 분석 창에서 담은 조합
    void ipc.takePrintList().then((requests) => requests.forEach(add));
    return off;
  }, [addMany]);

  async function handleOpenFile() {
    const res = await ipc.openFile();
    if (res.canceled) return;
    // 이미 담아 둔 AI·수동 조합이 사라지지 않도록 목록 뒤에 이어 붙인다
    const added = addMany(res.combinations, 'file');
    if (added < res.combinations.length) setNotice(duplicateNotice(res.combinations.length, added));
    const name = res.filePath;
    if (name && added > 0) setFileNames((prev) => (prev.includes(name) ? prev : [...prev, name]));
    setStatus(
      addedMessage('파일 조합', res.combinations.length, added) +
        (res.invalidLineCount > 0 ? ` · 잘못된 줄 ${res.invalidLineCount}개 무시` : ''),
    );
  }

  async function handlePrintSelected() {
    if (selectedNumbers.length === 0) return;
    setPrinting(true);
    setStatus(`선택 ${selectedNumbers.length}건 인쇄 작업 전송 중...`);
    try {
      const res = await ipc.print({ combinations: selectedNumbers, settings });
      setStatus(res.success ? '인쇄 작업 전송 완료' : `인쇄 실패: ${res.error}`);
      if (res.success) {
        // WinSpot 에 로그인되어 있으면 복기용 인쇄 이력으로 남긴다 (오프라인이어도 인쇄에는 영향 없음)
        const printed = selectedNumbers;
        void ipc.winspotRecordPrints(printed).then((r) => {
          if (r.ok) setStatus(`인쇄 작업 전송 완료 · ${r.data.inning}회 인쇄 이력 ${r.data.count}건 저장`);
        });
      }
    } finally {
      setPrinting(false);
    }
  }

  function handleToggleSelectAll(checked: boolean) {
    if (checked) selectAll();
    else clearSelection();
  }

  const confirmContent: ConfirmContent | null =
    confirmKind === 'selected'
      ? {
          icon: Trash2,
          title: `선택한 조합 ${selectedIds.size}개를 삭제할까요?`,
          description: '목록에서 지워지며 되돌릴 수 없습니다.',
          confirmLabel: '삭제',
          danger: true,
        }
      : confirmKind === 'all'
        ? {
            icon: Trash2,
            title: `조합 ${items.length}개를 모두 삭제할까요?`,
            description: '목록이 비워지며 되돌릴 수 없습니다.',
            confirmLabel: '모두 삭제',
            danger: true,
          }
        : notice;

  function handleConfirm() {
    if (!confirmKind) setNotice(null);
    if (confirmKind === 'selected') {
      const n = selectedIds.size;
      removeSelected();
      setStatus(`선택 ${n}건 삭제`);
    } else if (confirmKind === 'all') {
      const n = items.length;
      removeAll();
      setFileNames([]);
      setStatus(`전체 ${n}건 삭제`);
    }
    setConfirmKind(null);
  }

  async function handleOpenSettings() {
    await ipc.openSettingsWindow();
  }

  async function handleOpenManualInput() {
    await ipc.openManualInputWindow();
  }

  if (!loaded) {
    return (
      <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
        설정 로딩 중...
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col bg-background px-3 pb-2 pt-2 text-sm">
      {/* 상단 정보 영역 */}
      <div className="mb-2 flex gap-2">
        <div className="min-w-0 flex-1 rounded-[4px] border bg-card px-2 py-1 text-[11px] leading-tight">
          <div className="text-muted-foreground">
            <TitleIcon name="file" className="mr-1" />
            파일
          </div>
          <div className="truncate">{fileNames.join(', ') || '—'}</div>
        </div>
        <div className="w-28 shrink-0 rounded-[4px] border bg-card px-2 py-1 text-[11px] leading-tight">
          <div className="text-muted-foreground">
            <TitleIcon name="checklist" className="mr-1" />
            조합 / 선택
          </div>
          <div className="tabular-nums">
            {items.length} / {selectedIds.size}
          </div>
        </div>
      </div>

      {/* 본문: 리스트 + 버튼 패널 */}
      <div className="flex min-h-0 flex-1 gap-2">
        <div className="min-w-0 flex-1">
          <CombinationList
            items={items}
            selectedIds={selectedIds}
            onToggle={toggle}
            onSetSelected={setSelected}
          />
        </div>
        <ButtonPanel
          onOpenFile={handleOpenFile}
          onOpenManualInput={handleOpenManualInput}
          onOpenSettings={handleOpenSettings}
          onPrintSelected={handlePrintSelected}
          onToggleSelectAll={handleToggleSelectAll}
          onDeleteSelected={() => setConfirmKind('selected')}
          onDeleteAll={() => setConfirmKind('all')}
          onClose={() => void ipc.closePrintWindow()}
          hasItems={items.length > 0}
          hasSelection={selectedIds.size > 0}
          allSelected={allSelected}
          isPrinting={printing}
        />
      </div>

      {/* 상태바 */}
      <footer className="mt-1.5 flex items-center justify-between border-t pt-1 text-[11px] text-muted-foreground">
        <span className="truncate">{status}</span>
        <span className="ml-2 shrink-0 truncate">
          {settings.printer || '프린터 미설정'}
        </span>
      </footer>

      <ConfirmDialog content={confirmContent} onCancel={() => (confirmKind ? setConfirmKind(null) : setNotice(null))} onConfirm={handleConfirm} />
    </div>
  );
}
