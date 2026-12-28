import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, screen, shell, Tray } from 'electron';
import { basename, extname, join } from 'node:path';
import type {
  AppSettings,
  OpenFileResult,
  PrintListRequest,
  PrintPayload,
  SaveFileResult,
  TestPrintPayload,
} from '@shared/index';
import { parseLottoFile, saveLottoFile } from './services/file-parser';
import { listPrinters, printCombinations, testPrint } from './services/printer';
import { getAllSettings, setAllSettings } from './services/store';
import { aiChatStream, apiGet, apiPost, getStatus, login, logout, setPhoto } from './services/winspot';

/**
 * 창 흐름: 앱을 켜면 WinSpot 분석 창(로그인 → 분석)이 먼저 열리고,
 * 마킹 인쇄를 할 때 인쇄 창(mainWindow)이 열린다.
 * 두 창은 닫아도 숨겨질 뿐이고, 앱 종료는 트레이 메뉴에서만 한다.
 */
/** 마킹 인쇄 창 */
let mainWindow: BrowserWindow | null = null;
let settingsWindow: BrowserWindow | null = null;
let manualInputWindow: BrowserWindow | null = null;
/** WinSpot 분석 창 (시작 화면) */
let briefingWindow: BrowserWindow | null = null;
/** 참조를 놓으면 트레이 아이콘이 사라지므로 모듈 변수로 붙잡아 둔다 */
let tray: Tray | null = null;
let quitting = false;
/** 인쇄 창이 받을 준비가 되기 전에 담은 조합 */
let pendingPrintList: PrintListRequest[] = [];
/** 인쇄 창의 추가 결과(개수)를 기다리는 요청 */
const printListWaiters = new Map<number, (added: number) => void>();
let printListSeq = 0;
let printListReady = false;

const PRELOAD_PATH = join(__dirname, '../preload/preload.js');
const RENDERER_INDEX = join(__dirname, '../renderer/index.html');
const APP_TITLE = `WinSpot Lotto Studio v${app.getVersion()}`;
const BRIEFING_TITLE = `${APP_TITLE} — WinSpot 분석`;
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
    title: `${APP_TITLE} — 마킹 인쇄`,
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
  // 분석 창 등 다른 곳을 클릭해도 뒤로 가려지지 않고, 닫을 때까지 앞에 남는다
  mainWindow.setAlwaysOnTop(true);
  // 렌더러의 <title>이 윈도우 제목을 덮어쓰지 않도록 막고 버전 포함 제목을 유지.
  mainWindow.webContents.on('page-title-updated', (e) => {
    e.preventDefault();
    mainWindow?.setTitle(`${APP_TITLE} — 마킹 인쇄`);
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  loadRenderer(mainWindow, 'main');
  // DevTools는 자동으로 열지 않음. 필요 시 F12 / Ctrl+Shift+I 로 수동 토글.
  // (자동 오픈 시 Chromium DevTools 자체가 Autofill / source-map fetch 등에서
  // -32601 / "Failed to fetch" 같은 무해한 콘솔 로그를 쏟아내 노이즈를 만듦.)

  mainWindow.on('close', (e) => {
    // 숨기기만 한다. 다시 열면 조합 목록이 그대로 있다
    if (quitting) return;
    e.preventDefault();
    settingsWindow?.close();
    manualInputWindow?.close();
    mainWindow?.hide();
    if (briefingWindow?.isVisible()) briefingWindow.focus();
  });

  mainWindow.webContents.on('did-start-loading', () => {
    printListReady = false;
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
    printListReady = false;
  });
}

function showWindow(win: BrowserWindow) {
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function openPrintWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) showWindow(mainWindow);
  else createMainWindow();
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
    title: 'WinSpot Lotto Studio — 인쇄 설정',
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
    title: 'WinSpot Lotto Studio — 수동입력',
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
    showWindow(briefingWindow);
    return;
  }

  // 넉넉하게 열되, 작은 모니터에서는 작업 영역을 넘지 않게 한다
  const area = screen.getPrimaryDisplay().workAreaSize;
  briefingWindow = new BrowserWindow({
    width: Math.min(1320, area.width),
    height: Math.min(900, area.height),
    // AI 비서의 대화 목록·대화·번호판 세 칸이 나란히 들어가는 너비
    minWidth: Math.min(1180, area.width),
    minHeight: Math.min(660, area.height),
    title: BRIEFING_TITLE,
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
  briefingWindow.on('page-title-updated', (e) => e.preventDefault());
  loadRenderer(briefingWindow, 'briefing');

  briefingWindow.once('ready-to-show', () => {
    briefingWindow?.show();
  });

  briefingWindow.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    briefingWindow?.hide();
  });

  briefingWindow.on('closed', () => {
    briefingWindow = null;
  });
}

function createTray() {
  tray = new Tray(ICON_PATH);
  tray.setToolTip(APP_TITLE);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'WinSpot 분석', click: () => createBriefingWindow() },
      {
        label: '마킹 인쇄',
        // 로그인 전이면 로그인 화면부터
        click: () => (getStatus().loggedIn ? openPrintWindow() : createBriefingWindow()),
      },
      { type: 'separator' },
      { label: '종료', click: () => app.quit() },
    ]),
  );
  tray.on('click', () => createBriefingWindow());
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
    const options: Electron.OpenDialogOptions = {
      title: '로또 조합 파일 열기',
      filters: [{ name: 'Text', extensions: ['txt'] }],
      properties: ['openFile'],
    };
    // 항상 앞에 있는 인쇄 창에 가려지지 않도록 그 창에 붙여 띄운다
    const result = await (mainWindow ? dialog.showOpenDialog(mainWindow, options) : dialog.showOpenDialog(options));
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

  ipcMain.handle('file:save', async (event, groups: unknown, suggestedName: unknown): Promise<SaveFileResult> => {
    const valid =
      Array.isArray(groups) &&
      groups.length > 0 &&
      groups.every((g) => Array.isArray(g) && g.length > 0 && g.every((n) => Number.isInteger(n) && n >= 1 && n <= 45));
    if (!valid) return { status: 'error', error: '저장할 조합이 없습니다.' };

    const options: Electron.SaveDialogOptions = {
      title: '조합 파일 저장',
      defaultPath: typeof suggestedName === 'string' ? basename(suggestedName) : '조합.txt',
      filters: [{ name: 'Text', extensions: ['txt'] }],
    };
    // 인쇄 창이 떠 있으면 항상 앞에 있으므로 그 창에, 아니면 요청한 창에 붙여 띄운다
    const printVisible = mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized();
    const parent = printVisible ? mainWindow : BrowserWindow.fromWebContents(event.sender);
    const result = await (parent ? dialog.showSaveDialog(parent, options) : dialog.showSaveDialog(options));
    if (result.canceled || !result.filePath) return { status: 'canceled' };

    // 덮어쓰기는 저장 창이 확인한 이름일 때만 한다. 확장자를 붙여 이름이 달라지면 기존 파일을 지키고 실패시킨다
    const hasTxt = extname(result.filePath).toLowerCase() === '.txt';
    const filePath = hasTxt ? result.filePath : `${result.filePath}.txt`;
    try {
      await saveLottoFile(filePath, groups as number[][], hasTxt);
      return { status: 'saved', fileName: basename(filePath) };
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code === 'EEXIST') return { status: 'error', error: `${basename(filePath)} 파일이 이미 있습니다. 다른 이름으로 저장해 주세요.` };
      if (code === 'EPERM' || code === 'EACCES' || code === 'EBUSY') {
        return { status: 'error', error: '이 위치에 저장할 수 없습니다. 권한이 없거나 다른 프로그램에서 파일을 쓰고 있습니다.' };
      }
      return { status: 'error', error: `파일을 저장하지 못했습니다: ${(e as Error).message}` };
    }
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

  // WinSpot 분석 창 → 인쇄 목록 (수동 입력과 달리 5개씩 번호 그룹으로 들어간다). 담은 뒤 인쇄 창을 연다
  ipcMain.handle('print-list:add', async (_event, groups: unknown) => {
    if (!Array.isArray(groups) || groups.length === 0) return 0;
    const request: PrintListRequest = { id: ++printListSeq, groups };
    const added = new Promise<number>((resolve) => printListWaiters.set(request.id, resolve));
    if (mainWindow && !mainWindow.isDestroyed() && printListReady) {
      mainWindow.webContents.send('print-list:added', request);
    } else {
      pendingPrintList.push(request);
    }
    openPrintWindow();
    return added;
  });

  ipcMain.on('print-list:result', (_event, id: number, added: number) => {
    printListWaiters.get(id)?.(added);
    printListWaiters.delete(id);
  });

  ipcMain.handle('print-list:take', async () => {
    printListReady = true;
    const requests = pendingPrintList;
    pendingPrintList = [];
    return requests;
  });

  ipcMain.handle('print-window:open', async () => openPrintWindow());

  ipcMain.handle('print-window:close', async () => mainWindow?.close());

  ipcMain.handle('clipboard:write', async (_event, text: unknown) => {
    if (typeof text === 'string') clipboard.writeText(text);
  });

  ipcMain.handle('winspot:status', async () => getStatus());

  ipcMain.handle('winspot:login', async (_event, serverUrl: unknown, username: unknown, password: unknown) => {
    if (typeof serverUrl !== 'string' || typeof username !== 'string' || typeof password !== 'string') {
      return { ok: false, error: '아이디와 비밀번호를 입력해 주세요.' };
    }
    return login(serverUrl, username.trim(), password);
  });

  ipcMain.handle('winspot:logout', async () => {
    const status = logout();
    // 분석 창이 로그인 화면으로 돌아간다. 인쇄 창은 닫는다(목록은 남는다)
    if (mainWindow?.isVisible()) mainWindow.close();
    return status;
  });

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
  ipcMain.handle('winspot:deep-start', async (_event, inning: unknown, categories: unknown, size: unknown, presets: unknown) => {
    if (!Array.isArray(categories)) return { ok: false, error: '카테고리를 골라 주세요.' };
    return apiPost('/api/app/deep', {
      inning: typeof inning === 'number' ? inning : null,
      categories,
      ...(typeof size === 'number' ? { size } : {}),
      ...(Array.isArray(presets) ? { presets } : {}),
    });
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

  // 고른 조합을 winspot.kr 예상번호리스트에 저장
  ipcMain.handle('winspot:save-my-numbers', async (_event, req: unknown) => {
    if (!req || typeof req !== 'object') return { ok: false, error: '요청 형식이 올바르지 않습니다.' };
    return apiPost('/api/app/my-numbers', req);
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

  // AI 비서 대화 제목 요약·삭제 (목록과 내용은 winspot:get 으로 읽는다)
  ipcMain.handle('ai:conversation-title', async (_event, id: unknown) =>
    apiPost('/api/app/ai/conversation/title', { conversationId: id }, 60_000),
  );
  ipcMain.handle('ai:conversation-delete', async (_event, id: unknown) =>
    apiPost('/api/app/ai/conversation/delete', { conversationId: id }),
  );
}

const aiRequests = new Map<string, AbortController>();

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const win = briefingWindow ?? mainWindow;
    if (win) showWindow(win);
  });

  app.whenReady().then(() => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.winspot.omr-marker');
    }
    registerIpc();
    createTray();
    createBriefingWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createBriefingWindow();
    });
  });

  app.on('before-quit', () => {
    quitting = true;
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
