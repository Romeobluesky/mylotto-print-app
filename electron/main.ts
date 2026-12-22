import { app, BrowserWindow, clipboard, dialog, ipcMain, screen, shell } from 'electron';
import { basename, extname, join } from 'node:path';
import type { AppSettings, OpenFileResult, PrintPayload, TestPrintPayload } from '@shared/index';
import { parseLottoFile } from './services/file-parser';
import { listPrinters, printCombinations, testPrint } from './services/printer';
import { getAllSettings, setAllSettings } from './services/store';
import { aiChatStream, apiGet, apiPost, getStatus, login, logout, setPhoto } from './services/winspot';

let mainWindow: BrowserWindow | null = null;
let settingsWindow: BrowserWindow | null = null;
let manualInputWindow: BrowserWindow | null = null;
let briefingWindow: BrowserWindow | null = null;

const PRELOAD_PATH = join(__dirname, '../preload/preload.js');
const RENDERER_INDEX = join(__dirname, '../renderer/index.html');
const APP_TITLE = `WinSpot OMR Marker v${app.getVersion()}`;
// dev: 프로젝트 루트의 resources/icon.ico (__dirname = out/main/)
// packaged: electron-builder `extraResources`로 app.asar 옆 resources/ 디렉토리에 위치
const ICON_PATH = app.isPackaged
  ? join(process.resourcesPath, 'icon.ico')
  : join(__dirname, '../../resources/icon.ico');

function loadRenderer(
  win: BrowserWindow,
  route: 'main' | 'settings' | 'manual-input' | 'briefing',
) {
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) {
    win.loadURL(`${devUrl}#/${route}`);
  } else {
    win.loadFile(RENDERER_INDEX, { hash: `/${route}` });
  }
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 520,
    height: 640,
    minWidth: 520,
    maxWidth: 520,
    minHeight: 640,
    maxHeight: 640,
    maximizable: false,
    fullscreenable: false,
    title: APP_TITLE,
    icon: ICON_PATH,
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      sandbox: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  // 렌더러의 <title>이 윈도우 제목을 덮어쓰지 않도록 막고 버전 포함 제목을 유지.
  mainWindow.webContents.on('page-title-updated', (e) => {
    e.preventDefault();
    mainWindow?.setTitle(APP_TITLE);
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  loadRenderer(mainWindow, 'main');
  // DevTools는 자동으로 열지 않음. 필요 시 F12 / Ctrl+Shift+I 로 수동 토글.
  // (자동 오픈 시 Chromium DevTools 자체가 Autofill / source-map fetch 등에서
  // -32601 / "Failed to fetch" 같은 무해한 콘솔 로그를 쏟아내 노이즈를 만듦.)

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }

  settingsWindow = new BrowserWindow({
    width: 960,
    height: 600,
    minWidth: 960,
    maxWidth: 960,
    minHeight: 600,
    maxHeight: 600,
    maximizable: false,
    fullscreenable: false,
    parent: mainWindow ?? undefined,
    modal: false,
    title: 'WinSpot OMR Marker — 인쇄 설정',
    icon: ICON_PATH,
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    show: false,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      sandbox: true,
    },
  });

  settingsWindow.setMenuBarVisibility(false);
  loadRenderer(settingsWindow, 'settings');

  settingsWindow.once('ready-to-show', () => {
    settingsWindow?.show();
  });

  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

function createManualInputWindow() {
  if (manualInputWindow && !manualInputWindow.isDestroyed()) {
    manualInputWindow.focus();
    return;
  }

  manualInputWindow = new BrowserWindow({
    width: 560,
    height: 480,
    minWidth: 560,
    maxWidth: 560,
    minHeight: 480,
    maxHeight: 480,
    maximizable: false,
    fullscreenable: false,
    parent: mainWindow ?? undefined,
    modal: false,
    title: 'WinSpot OMR Marker — 수동입력',
    icon: ICON_PATH,
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    show: false,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      sandbox: true,
    },
  });

  manualInputWindow.setMenuBarVisibility(false);
  loadRenderer(manualInputWindow, 'manual-input');

  manualInputWindow.once('ready-to-show', () => {
    manualInputWindow?.show();
  });

  manualInputWindow.on('closed', () => {
    manualInputWindow = null;
  });
}

function createBriefingWindow() {
  if (briefingWindow && !briefingWindow.isDestroyed()) {
    briefingWindow.focus();
    return;
  }

  // 넉넉하게 열되, 작은 모니터에서는 작업 영역을 넘지 않게 한다
  const area = screen.getPrimaryDisplay().workAreaSize;
  briefingWindow = new BrowserWindow({
    width: Math.min(1320, area.width),
    height: Math.min(900, area.height),
    minWidth: Math.min(1024, area.width),
    minHeight: Math.min(660, area.height),
    title: 'WinSpot OMR Marker — WinSpot 분석',
    icon: ICON_PATH,
    autoHideMenuBar: true,
    backgroundColor: '#101216',
    show: false,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      sandbox: true,
    },
  });

  briefingWindow.setMenuBarVisibility(false);
  loadRenderer(briefingWindow, 'briefing');

  briefingWindow.once('ready-to-show', () => {
    briefingWindow?.show();
  });

  briefingWindow.on('closed', () => {
    briefingWindow = null;
  });
}

function broadcastSettingsChanged(settings: AppSettings) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('settings:changed', settings);
    }
  }
}

function registerIpc() {
  ipcMain.handle('file:open', async (): Promise<OpenFileResult> => {
    const result = await dialog.showOpenDialog({
      title: '로또 조합 파일 열기',
      filters: [{ name: 'Text', extensions: ['txt'] }],
      properties: ['openFile'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true, combinations: [], invalidLineCount: 0 };
    }
    const filePath = result.filePaths[0];
    const parsed = await parseLottoFile(filePath);
    return {
      canceled: false,
      filePath: basename(filePath, extname(filePath)),
      combinations: parsed.combinations,
      invalidLineCount: parsed.invalidLineCount,
    };
  });

  ipcMain.handle('printer:list', async () => listPrinters());

  ipcMain.handle('printer:print', async (_event, payload: PrintPayload) =>
    printCombinations(payload.combinations, payload.settings),
  );

  ipcMain.handle('printer:test', async (_event, payload: TestPrintPayload) =>
    testPrint(payload.settings),
  );

  ipcMain.handle('store:get-all', async (): Promise<AppSettings> => getAllSettings());

  ipcMain.handle('store:set-all', async (_event, settings: AppSettings) => {
    setAllSettings(settings);
    broadcastSettingsChanged(getAllSettings());
  });

  ipcMain.handle('settings:open', async () => {
    createSettingsWindow();
  });

  ipcMain.handle('settings:close', async () => {
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.close();
    }
  });

  ipcMain.handle('manual-input:open', async () => {
    createManualInputWindow();
  });

  ipcMain.handle('manual-input:close', async () => {
    if (manualInputWindow && !manualInputWindow.isDestroyed()) {
      manualInputWindow.close();
    }
  });

  ipcMain.handle('manual-input:submit', async (_event, groups: number[][]) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('manual-input:submitted', groups);
    }
  });

  // WinSpot 분석 창 → 메인 창 인쇄 목록 (수동 입력과 달리 5개씩 번호 그룹으로 들어간다)
  ipcMain.handle('print-list:add', async (_event, groups: number[][]) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('print-list:added', groups);
    }
  });

  ipcMain.handle('clipboard:write', async (_event, text: unknown) => {
    if (typeof text === 'string') clipboard.writeText(text);
  });

  ipcMain.handle('briefing:open', async () => {
    createBriefingWindow();
  });

  ipcMain.handle('winspot:status', async () => getStatus());

  ipcMain.handle('winspot:login', async (_event, serverUrl: unknown, username: unknown, password: unknown) => {
    if (typeof serverUrl !== 'string' || typeof username !== 'string' || typeof password !== 'string') {
      return { ok: false, error: '아이디와 비밀번호를 입력해 주세요.' };
    }
    return login(serverUrl, username.trim(), password);
  });

  ipcMain.handle('winspot:logout', async () => logout());

  ipcMain.handle('winspot:set-photo', async (_event, photo: unknown) => setPhoto(photo));

  ipcMain.handle('winspot:get', async (_event, path: unknown) => {
    if (typeof path !== 'string') return { ok: false, error: '허용되지 않은 요청입니다.' };
    return apiGet(path);
  });

  ipcMain.handle('winspot:generate', async (_event, req: unknown) => {
    if (!req || typeof req !== 'object') return { ok: false, error: '요청 형식이 올바르지 않습니다.' };
    return apiPost('/api/app/combinations/generate', req);
  });

  // AI 회차 브리핑 생성 (최대 수 분 걸릴 수 있어 시간 제한을 길게 둔다)
  ipcMain.handle('winspot:briefing-generate', async (_event, inning: unknown, force: unknown) => {
    return apiPost(
      '/api/app/briefing',
      { inning: typeof inning === 'number' ? inning : null, force: force === true },
      5 * 60 * 1000,
    );
  });

  // 심층 분석 시작 (서버가 바로 응답하고 뒤에서 계속 만든다. 진행 상황은 winspot:get 으로 확인)
  ipcMain.handle('winspot:deep-start', async (_event, inning: unknown, categories: unknown) => {
    if (!Array.isArray(categories)) return { ok: false, error: '카테고리를 골라 주세요.' };
    return apiPost('/api/app/deep', { inning: typeof inning === 'number' ? inning : null, categories });
  });

  // 메인 창에서 실제로 인쇄한 조합 기록 (로그인 상태일 때만, 실패해도 인쇄에는 영향 없음)
  ipcMain.handle('winspot:record-prints', async (_event, combos: unknown) => {
    if (!getStatus().loggedIn || !Array.isArray(combos) || combos.length === 0) {
      return { ok: false, error: '기록하지 않음' };
    }
    return apiPost('/api/app/prints', { combos });
  });

  ipcMain.handle('winspot:record-picks', async (_event, req: unknown) => {
    if (!req || typeof req !== 'object') return { ok: false, error: '요청 형식이 올바르지 않습니다.' };
    return apiPost('/api/app/review/picks', req);
  });

  ipcMain.handle('ai:chat', async (event, requestId: unknown, message: unknown, conversationId: unknown) => {
    if (typeof requestId !== 'string' || typeof message !== 'string') return;
    const sender = event.sender;
    const controller = new AbortController();
    aiRequests.set(requestId, controller);
    const send = (ev: unknown) => {
      if (!sender.isDestroyed()) sender.send('ai:event', requestId, ev);
    };
    sender.once('destroyed', () => controller.abort());
    try {
      await aiChatStream(
        { message, conversationId: typeof conversationId === 'string' ? conversationId : null },
        send,
        controller.signal,
      );
    } finally {
      aiRequests.delete(requestId);
      send({ type: 'end' });
    }
  });

  ipcMain.handle('ai:cancel', async (_event, requestId: unknown) => {
    if (typeof requestId === 'string') aiRequests.get(requestId)?.abort();
  });
}

const aiRequests = new Map<string, AbortController>();

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.winspot.omr-marker');
    }
    registerIpc();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
