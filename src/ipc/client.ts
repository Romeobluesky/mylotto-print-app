import type {
  ApiBridge,
  AppSettings,
  OpenFileResult,
  PrintPayload,
  PrintResult,
  PrinterInfo,
  TestPrintPayload,
  WinspotAiEvent,
  WinspotGenerateRequest,
  WinspotGenerateResult,
  WinspotResult,
  WinspotStatus,
  WinspotPickRequest,
  WinspotSaveNumbersRequest,
  WinspotSaveNumbersResult,
  WinspotBriefingResponse,
  WinspotDeepResponse,
  PrintListRequest,
  SaveFileResult,
} from '@shared/index';

function bridge(): ApiBridge {
  if (typeof window === 'undefined' || !window.api) {
    throw new Error('Electron API bridge not available. Are you running outside Electron?');
  }
  return window.api;
}

export const ipc = {
  openFile: (): Promise<OpenFileResult> => bridge().openFile(),
  saveCombinations: (groups: number[][], suggestedName: string): Promise<SaveFileResult> =>
    bridge().saveCombinations(groups, suggestedName),
  listPrinters: (): Promise<PrinterInfo[]> => bridge().listPrinters(),
  print: (payload: PrintPayload): Promise<PrintResult> => bridge().print(payload),
  testPrint: (payload: TestPrintPayload): Promise<PrintResult> => bridge().testPrint(payload),
  getSettings: (): Promise<AppSettings> => bridge().getSettings(),
  setSettings: (settings: AppSettings): Promise<void> => bridge().setSettings(settings),
  openSettingsWindow: (): Promise<void> => bridge().openSettingsWindow(),
  closeSettingsWindow: (): Promise<void> => bridge().closeSettingsWindow(),
  onSettingsChanged: (cb: (settings: AppSettings) => void): (() => void) =>
    bridge().onSettingsChanged(cb),
  openManualInputWindow: (): Promise<void> => bridge().openManualInputWindow(),
  closeManualInputWindow: (): Promise<void> => bridge().closeManualInputWindow(),
  submitManualInput: (groups: number[][]): Promise<void> => bridge().submitManualInput(groups),
  onManualInputSubmit: (cb: (groups: number[][]) => void): (() => void) =>
    bridge().onManualInputSubmit(cb),
  winspotStatus: (): Promise<WinspotStatus> => bridge().winspotStatus(),
  winspotLogin: (serverUrl: string, username: string, password: string) =>
    bridge().winspotLogin(serverUrl, username, password),
  winspotLogout: (): Promise<WinspotStatus> => bridge().winspotLogout(),
  openPrintWindow: (): Promise<void> => bridge().openPrintWindow(),
  closePrintWindow: (): Promise<void> => bridge().closePrintWindow(),
  winspotSetPhoto: (photo: string | null): Promise<WinspotResult<WinspotStatus>> => bridge().winspotSetPhoto(photo),
  winspotGet: <T,>(path: string): Promise<WinspotResult<T>> => bridge().winspotGet<T>(path),
  winspotGenerate: (req: WinspotGenerateRequest): Promise<WinspotResult<WinspotGenerateResult>> =>
    bridge().winspotGenerate(req),
  winspotGenerateBriefing: (inning: number | null, force: boolean): Promise<WinspotResult<WinspotBriefingResponse>> =>
    bridge().winspotGenerateBriefing(inning, force),
  winspotStartDeep: (inning: number | null, categories: string[], size?: number, presets?: string[]): Promise<WinspotResult<WinspotDeepResponse>> =>
    bridge().winspotStartDeep(inning, categories, size, presets),
  winspotRecordPrints: (combos: number[][]): Promise<WinspotResult<{ inning: number; count: number }>> =>
    bridge().winspotRecordPrints(combos),
  winspotRecordPicks: (req: WinspotPickRequest): Promise<WinspotResult<{ id: number; inning: number }>> =>
    bridge().winspotRecordPicks(req),
  winspotSaveMyNumbers: (req: WinspotSaveNumbersRequest): Promise<WinspotResult<WinspotSaveNumbersResult>> =>
    bridge().winspotSaveMyNumbers(req),
  aiChat: (requestId: string, message: string, conversationId: string | null): Promise<void> =>
    bridge().aiChat(requestId, message, conversationId),
  aiCancel: (requestId: string): Promise<void> => bridge().aiCancel(requestId),
  onAiEvent: (cb: (requestId: string, event: WinspotAiEvent) => void): (() => void) =>
    bridge().onAiEvent(cb),
  aiSummarizeTitle: (conversationId: string): Promise<WinspotResult<{ title: string | null }>> =>
    bridge().aiSummarizeTitle(conversationId),
  aiDeleteConversation: (conversationId: string): Promise<WinspotResult<{ deleted: true }>> =>
    bridge().aiDeleteConversation(conversationId),
  addToPrintList: (groups: number[][]): Promise<number> => bridge().addToPrintList(groups),
  takePrintList: (): Promise<PrintListRequest[]> => bridge().takePrintList(),
  onPrintListAdd: (cb: (request: PrintListRequest) => void): (() => void) => bridge().onPrintListAdd(cb),
  reportPrintListAdded: (id: number, added: number): void => bridge().reportPrintListAdded(id, added),
  copyText: (text: string): Promise<void> => bridge().copyText(text),
};
