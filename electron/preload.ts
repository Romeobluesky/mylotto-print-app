import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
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

const api: ApiBridge = {
  openFile: () => ipcRenderer.invoke('file:open') as Promise<OpenFileResult>,
  saveCombinations: (groups: number[][], suggestedName: string) =>
    ipcRenderer.invoke('file:save', groups, suggestedName) as Promise<SaveFileResult>,
  listPrinters: () => ipcRenderer.invoke('printer:list') as Promise<PrinterInfo[]>,
  print: (payload: PrintPayload) =>
    ipcRenderer.invoke('printer:print', payload) as Promise<PrintResult>,
  testPrint: (payload: TestPrintPayload) =>
    ipcRenderer.invoke('printer:test', payload) as Promise<PrintResult>,
  getSettings: () => ipcRenderer.invoke('store:get-all') as Promise<AppSettings>,
  setSettings: (settings: AppSettings) =>
    ipcRenderer.invoke('store:set-all', settings) as Promise<void>,
  openSettingsWindow: () => ipcRenderer.invoke('settings:open') as Promise<void>,
  closeSettingsWindow: () => ipcRenderer.invoke('settings:close') as Promise<void>,
  onSettingsChanged: (callback: (settings: AppSettings) => void) => {
    const handler = (_event: IpcRendererEvent, settings: AppSettings) => callback(settings);
    ipcRenderer.on('settings:changed', handler);
    return () => {
      ipcRenderer.removeListener('settings:changed', handler);
    };
  },
  openManualInputWindow: () => ipcRenderer.invoke('manual-input:open') as Promise<void>,
  closeManualInputWindow: () => ipcRenderer.invoke('manual-input:close') as Promise<void>,
  submitManualInput: (groups: number[][]) =>
    ipcRenderer.invoke('manual-input:submit', groups) as Promise<void>,
  onManualInputSubmit: (callback: (groups: number[][]) => void) => {
    const handler = (_event: IpcRendererEvent, groups: number[][]) => callback(groups);
    ipcRenderer.on('manual-input:submitted', handler);
    return () => {
      ipcRenderer.removeListener('manual-input:submitted', handler);
    };
  },
  winspotStatus: () => ipcRenderer.invoke('winspot:status') as Promise<WinspotStatus>,
  winspotLogin: (serverUrl: string, username: string, password: string) =>
    ipcRenderer.invoke('winspot:login', serverUrl, username, password) as Promise<
      WinspotResult<WinspotStatus>
    >,
  winspotLogout: () => ipcRenderer.invoke('winspot:logout') as Promise<WinspotStatus>,
  openPrintWindow: () => ipcRenderer.invoke('print-window:open') as Promise<void>,
  closePrintWindow: () => ipcRenderer.invoke('print-window:close') as Promise<void>,
  winspotSetPhoto: (photo: string | null) =>
    ipcRenderer.invoke('winspot:set-photo', photo) as Promise<WinspotResult<WinspotStatus>>,
  winspotGet: <T,>(path: string) =>
    ipcRenderer.invoke('winspot:get', path) as Promise<WinspotResult<T>>,
  winspotGenerate: (req: WinspotGenerateRequest) =>
    ipcRenderer.invoke('winspot:generate', req) as Promise<WinspotResult<WinspotGenerateResult>>,
  winspotGenerateBriefing: (inning: number | null, force: boolean) =>
    ipcRenderer.invoke('winspot:briefing-generate', inning, force) as Promise<WinspotResult<WinspotBriefingResponse>>,
  winspotStartDeep: (inning: number | null, categories: string[], size?: number, presets?: string[]) =>
    ipcRenderer.invoke('winspot:deep-start', inning, categories, size, presets) as Promise<WinspotResult<WinspotDeepResponse>>,
  winspotRecordPrints: (combos: number[][]) =>
    ipcRenderer.invoke('winspot:record-prints', combos) as Promise<WinspotResult<{ inning: number; count: number }>>,
  winspotRecordPicks: (req: WinspotPickRequest) =>
    ipcRenderer.invoke('winspot:record-picks', req) as Promise<WinspotResult<{ id: number; inning: number }>>,
  winspotSaveMyNumbers: (req: WinspotSaveNumbersRequest) =>
    ipcRenderer.invoke('winspot:save-my-numbers', req) as Promise<WinspotResult<WinspotSaveNumbersResult>>,
  aiChat: (requestId: string, message: string, conversationId: string | null) =>
    ipcRenderer.invoke('ai:chat', requestId, message, conversationId) as Promise<void>,
  aiCancel: (requestId: string) => ipcRenderer.invoke('ai:cancel', requestId) as Promise<void>,
  onAiEvent: (callback: (requestId: string, event: WinspotAiEvent) => void) => {
    const handler = (_event: IpcRendererEvent, requestId: string, ev: WinspotAiEvent) =>
      callback(requestId, ev);
    ipcRenderer.on('ai:event', handler);
    return () => {
      ipcRenderer.removeListener('ai:event', handler);
    };
  },
  aiSummarizeTitle: (conversationId: string) =>
    ipcRenderer.invoke('ai:conversation-title', conversationId) as Promise<WinspotResult<{ title: string | null }>>,
  aiDeleteConversation: (conversationId: string) =>
    ipcRenderer.invoke('ai:conversation-delete', conversationId) as Promise<WinspotResult<{ deleted: true }>>,
  addToPrintList: (groups: number[][]) => ipcRenderer.invoke('print-list:add', groups) as Promise<number>,
  takePrintList: () => ipcRenderer.invoke('print-list:take') as Promise<PrintListRequest[]>,
  reportPrintListAdded: (id: number, added: number) => ipcRenderer.send('print-list:result', id, added),
  onPrintListAdd: (callback: (request: PrintListRequest) => void) => {
    const handler = (_event: IpcRendererEvent, request: PrintListRequest) => callback(request);
    ipcRenderer.on('print-list:added', handler);
    return () => {
      ipcRenderer.removeListener('print-list:added', handler);
    };
  },
  copyText: (text: string) => ipcRenderer.invoke('clipboard:write', text) as Promise<void>,
};

contextBridge.exposeInMainWorld('api', api);
