import { safeStorage } from 'electron';
import Store from 'electron-store';
import type { WinspotResult, WinspotStatus } from '@shared/index';

/**
 * WinSpot 서버 연동 (메인 프로세스 전용).
 *
 * - 토큰은 렌더러에 절대 넘기지 않는다. 렌더러는 IPC 로 "이 경로 데이터 주세요" 만 요청한다.
 * - refresh 토큰은 Windows DPAPI(safeStorage)로 암호화해 electron-store 에 보관 → 앱 재실행 시 자동 로그인.
 * - access 토큰은 메모리에만 두고, 만료(401)되면 refresh 로 한 번 재발급 후 재시도.
 * - 요청 경로는 /api/app/ 아래로만 허용.
 */

export const DEFAULT_SERVER_URL = process.env.WINSPOT_SERVER_URL || 'https://winspot.kr';
const REQUEST_TIMEOUT_MS = 20_000;

interface WinspotStoreShape {
  serverUrl: string;
  userName: string;
  /** safeStorage 로 암호화한 refresh 토큰 (base64) */
  refreshTokenEnc: string;
  /** 프로필 사진 (이 PC 에만 저장). 키 = 서버 주소 + 사용자 이름, 값 = data URL. 로그아웃해도 남긴다 */
  photos: Record<string, string>;
}

const store = new Store<WinspotStoreShape>({
  name: 'winspot',
  defaults: { serverUrl: DEFAULT_SERVER_URL, userName: '', refreshTokenEnc: '', photos: {} },
});

let accessToken: string | null = null;
let accessExpiresAt = 0;
/** 복호화한 refresh 토큰 캐시 (safeStorage 를 못 쓰면 이번 실행 동안만 여기에만 보관) */
let memoryRefreshToken: string | null = null;

/** 이 앱이 맞춰 만든 WinSpot 앱 API 버전 (서버 APP_API_VERSION 과 같아야 함) */
const SUPPORTED_API_VERSION = 1;

interface TokenResponse {
  apiVersion?: number;
  accessToken: string;
  accessExpiresAt: number;
  refreshToken: string;
  refreshExpiresAt: number;
  user: { id: string; name: string };
}

function normalizeServerUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    // http 는 로컬 개발 서버만 허용 (비밀번호가 평문으로 오가지 않도록)
    if (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

function saveRefreshToken(token: string) {
  if (!token) {
    store.set('refreshTokenEnc', '');
    return;
  }
  if (!safeStorage.isEncryptionAvailable()) {
    // 암호화를 못 쓰면 디스크에 남기지 않는다 (이번 실행 동안만 로그인 유지)
    store.set('refreshTokenEnc', '');
    memoryRefreshToken = token;
    return;
  }
  store.set('refreshTokenEnc', safeStorage.encryptString(token).toString('base64'));
  memoryRefreshToken = token;
}


function loadRefreshToken(): string | null {
  if (memoryRefreshToken) return memoryRefreshToken;
  const enc = store.get('refreshTokenEnc');
  if (!enc || !safeStorage.isEncryptionAvailable()) return null;
  try {
    memoryRefreshToken = safeStorage.decryptString(Buffer.from(enc, 'base64'));
    return memoryRefreshToken;
  } catch {
    store.set('refreshTokenEnc', '');
    return null;
  }
}

/** 서버 앱 API 버전이 맞지 않으면 안내 문구, 맞으면 null */
function versionProblem(t: TokenResponse): string | null {
  const v = typeof t.apiVersion === 'number' ? t.apiVersion : 0;
  if (v === SUPPORTED_API_VERSION) return null;
  return v < SUPPORTED_API_VERSION
    ? `WinSpot 서버가 이 앱보다 오래된 버전입니다 (서버 API ${v}, 앱 ${SUPPORTED_API_VERSION}). 서버를 업데이트해 주세요.`
    : `이 앱이 WinSpot 서버보다 오래된 버전입니다 (서버 API ${v}, 앱 ${SUPPORTED_API_VERSION}). 앱을 업데이트해 주세요.`;
}

function applyTokens(t: TokenResponse) {
  accessToken = t.accessToken;
  accessExpiresAt = t.accessExpiresAt;
  saveRefreshToken(t.refreshToken);
  store.set('userName', t.user.name);
}

function clearSession() {
  accessToken = null;
  accessExpiresAt = 0;
  memoryRefreshToken = null;
  store.set('refreshTokenEnc', '');
  store.set('userName', '');
}

async function httpJson(
  method: 'GET' | 'POST',
  path: string,
  opts: { body?: unknown; token?: string; timeoutMs?: number } = {},
): Promise<{ status: number; data: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${store.get('serverUrl')}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: controller.signal,
    });
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    return { status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

function errorMessage(data: unknown, fallback: string): string {
  const msg = (data as { error?: { message?: unknown } } | null)?.error?.message;
  return typeof msg === 'string' && msg ? msg : fallback;
}

function networkError(e: unknown): string {
  if (e instanceof Error && e.name === 'AbortError') return 'WinSpot 서버 응답이 없습니다. 잠시 후 다시 시도해 주세요.';
  return 'WinSpot 서버에 연결할 수 없습니다. 인터넷 연결과 서버 주소를 확인해 주세요.';
}

/**
 * refresh 토큰으로 access 재발급. 동시에 여러 요청이 와도 한 번만 수행.
 * - ok: 재발급 성공
 * - login: 다시 로그인해야 함 (토큰 없음·만료·무효)
 * - network: 서버에 닿지 못함 (로그인은 그대로 유지)
 */
type RefreshResult = 'ok' | 'login' | 'network';
let refreshingResult: Promise<RefreshResult> | null = null;

async function refreshAccess(): Promise<RefreshResult> {
  if (refreshingResult) return refreshingResult;
  refreshingResult = (async (): Promise<RefreshResult> => {
    const refreshToken = loadRefreshToken();
    if (!refreshToken) return 'login';
    try {
      const { status, data } = await httpJson('POST', '/api/app/auth/refresh', { body: { refreshToken } });
      if (status === 200) {
        if (versionProblem(data as TokenResponse)) {
          // 서버와 앱 버전이 달라졌으면 다시 로그인하게 해서 로그인 화면에 이유를 보여준다
          clearSession();
          return 'login';
        }
        applyTokens(data as TokenResponse);
        return 'ok';
      }
      if (status === 401) {
        clearSession();
        return 'login';
      }
      return 'network';
    } catch {
      return 'network';
    }
  })();
  try {
    return await refreshingResult;
  } finally {
    refreshingResult = null;
  }
}

const NETWORK_ERROR = 'WinSpot 서버에 연결할 수 없습니다. 서버가 켜져 있는지, 서버 주소가 맞는지 확인해 주세요.';

function refreshFailure(r: RefreshResult): { ok: false; error: string; needLogin?: boolean } {
  return r === 'login'
    ? { ok: false, error: '로그인이 필요합니다.', needLogin: true }
    : { ok: false, error: NETWORK_ERROR };
}

const photoKey = () => `${store.get('serverUrl')}|${store.get('userName')}`;
/** 렌더러가 256px 로 줄여 보내므로 보통 수십 KB. 그보다 훨씬 크면 잘못된 요청으로 본다 */
const MAX_PHOTO_LENGTH = 500_000;

export function getStatus(): WinspotStatus {
  const loggedIn = !!accessToken || !!loadRefreshToken();
  return {
    serverUrl: store.get('serverUrl'),
    loggedIn,
    userName: store.get('userName') || null,
    photo: loggedIn ? (store.get('photos')[photoKey()] ?? null) : null,
  };
}

/** 프로필 사진 저장. null 이면 삭제 */
export function setPhoto(photo: unknown): WinspotResult<WinspotStatus> {
  if (!getStatus().loggedIn) return { ok: false, error: '로그인이 필요합니다.', needLogin: true };
  const photos = { ...store.get('photos') };
  if (photo === null) {
    delete photos[photoKey()];
  } else if (
    typeof photo === 'string' &&
    photo.length <= MAX_PHOTO_LENGTH &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(photo)
  ) {
    photos[photoKey()] = photo;
  } else {
    return { ok: false, error: '사진 형식이 올바르지 않습니다.' };
  }
  try {
    store.set('photos', photos);
  } catch {
    return { ok: false, error: '사진을 저장하지 못했습니다.' };
  }
  return { ok: true, data: getStatus() };
}

export async function login(serverUrl: string, username: string, password: string): Promise<WinspotResult<WinspotStatus>> {
  const origin = normalizeServerUrl(serverUrl);
  if (!origin) {
    return { ok: false, error: '서버 주소가 올바르지 않습니다. https:// 로 시작하는 주소를 입력해 주세요.' };
  }
  if (origin !== store.get('serverUrl')) {
    clearSession();
    store.set('serverUrl', origin);
  }
  try {
    const { status, data } = await httpJson('POST', '/api/app/auth/login', { body: { username, password } });
    if (status !== 200) {
      return { ok: false, error: errorMessage(data, `로그인에 실패했습니다. (HTTP ${status})`), unavailable: status >= 500 };
    }
    const problem = versionProblem(data as TokenResponse);
    if (problem) return { ok: false, error: problem, unavailable: true };
    applyTokens(data as TokenResponse);
    return { ok: true, data: getStatus() };
  } catch (e) {
    return { ok: false, error: networkError(e), unavailable: true };
  }
}

export function logout(): WinspotStatus {
  clearSession();
  return getStatus();
}

const ALLOWED_PATH = /^\/api\/app\/[A-Za-z0-9/_-]+(\?[A-Za-z0-9=&_-]*)?$/;

function isAllowedPath(path: string): boolean {
  return ALLOWED_PATH.test(path) && !path.startsWith('/api/app/auth/');
}

/** 유효한 access 토큰 확보 (만료 30초 전이면 미리 재발급) */
async function ensureAccess(): Promise<RefreshResult> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (accessToken && accessExpiresAt - 30 > nowSec) return 'ok';
  return refreshAccess();
}

async function apiRequest<T>(
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
  timeoutMs?: number,
): Promise<WinspotResult<T>> {
  if (!isAllowedPath(path)) return { ok: false, error: '허용되지 않은 요청입니다.' };
  const access = await ensureAccess();
  if (access !== 'ok') return refreshFailure(access);

  try {
    let res = await httpJson(method, path, { token: accessToken!, body, timeoutMs });
    if (res.status === 401) {
      accessToken = null;
      const again = await refreshAccess();
      if (again !== 'ok') return refreshFailure(again);
      res = await httpJson(method, path, { token: accessToken!, body, timeoutMs });
    }
    if (res.status !== 200) {
      return { ok: false, error: errorMessage(res.data, `요청에 실패했습니다. (HTTP ${res.status})`) };
    }
    return { ok: true, data: res.data as T };
  } catch (e) {
    return { ok: false, error: networkError(e) };
  }
}

export function apiGet<T = unknown>(path: string): Promise<WinspotResult<T>> {
  return apiRequest<T>('GET', path);
}

export function apiPost<T = unknown>(path: string, body: unknown, timeoutMs?: number): Promise<WinspotResult<T>> {
  return apiRequest<T>('POST', path, body ?? {}, timeoutMs);
}

/* ── AI 대화 (SSE 스트리밍) ── */

const AI_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * POST /api/app/ai/chat 의 SSE 응답을 읽어 이벤트마다 onEvent 로 넘긴다.
 * 끝나면(정상·오류·취소 모두) resolve. 연결 단계 오류는 { type:'error' } 이벤트로 보낸다.
 */
export async function aiChatStream(
  body: { message: string; conversationId: string | null },
  onEvent: (event: unknown) => void,
  signal: AbortSignal,
): Promise<void> {
  const fail = (message: string, needLogin = false) => onEvent({ type: 'error', message, needLogin });

  const access = await ensureAccess();
  if (access !== 'ok') {
    const f = refreshFailure(access);
    return fail(f.error, !!f.needLogin);
  }

  const timeout = AbortSignal.timeout(AI_TIMEOUT_MS);
  const combined = AbortSignal.any([signal, timeout]);

  const open = () =>
    fetch(`${store.get('serverUrl')}/api/app/ai/chat`, {
      method: 'POST',
      headers: {
        Accept: 'text/event-stream',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(body),
      signal: combined,
    });

  let res: Response;
  try {
    res = await open();
    if (res.status === 401) {
      accessToken = null;
      const again = await refreshAccess();
      if (again !== 'ok') {
        const f = refreshFailure(again);
        return fail(f.error, !!f.needLogin);
      }
      res = await open();
    }
  } catch (e) {
    if (signal.aborted) return;
    return fail(timeout.aborted ? 'AI 응답이 너무 오래 걸려 중단했습니다.' : networkError(e));
  }

  if (res.status !== 200 || !res.body) {
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      /* 본문 없음 */
    }
    return fail(errorMessage(data, `AI 요청에 실패했습니다. (HTTP ${res.status})`));
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx: number;
      while ((idx = buffer.indexOf('\n\n')) >= 0) {
        const chunk = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        for (const line of chunk.split('\n')) {
          if (!line.startsWith('data:')) continue;
          try {
            onEvent(JSON.parse(line.slice(5).trim()));
          } catch {
            /* 잘못된 줄은 건너뜀 */
          }
        }
      }
    }
  } catch (e) {
    if (signal.aborted) return;
    fail(timeout.aborted ? 'AI 응답이 너무 오래 걸려 중단했습니다.' : networkError(e));
  }
}
