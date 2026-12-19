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
}

const store = new Store<WinspotStoreShape>({
  name: 'winspot',
  defaults: { serverUrl: DEFAULT_SERVER_URL, userName: '', refreshTokenEnc: '' },
});

let accessToken: string | null = null;
let accessExpiresAt = 0;
let refreshing: Promise<boolean> | null = null;
/** 복호화한 refresh 토큰 캐시 (safeStorage 를 못 쓰면 이번 실행 동안만 여기에만 보관) */
let memoryRefreshToken: string | null = null;

interface TokenResponse {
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
  opts: { body?: unknown; token?: string } = {},
): Promise<{ status: number; data: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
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

/** refresh 토큰으로 access 재발급. 동시에 여러 요청이 와도 한 번만 수행 */
async function refreshAccess(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const refreshToken = loadRefreshToken();
    if (!refreshToken) return false;
    try {
      const { status, data } = await httpJson('POST', '/api/app/auth/refresh', { body: { refreshToken } });
      if (status === 200) {
        applyTokens(data as TokenResponse);
        return true;
      }
      if (status === 401) clearSession();
      return false;
    } catch {
      return false;
    }
  })();
  try {
    return await refreshing;
  } finally {
    refreshing = null;
  }
}

export function getStatus(): WinspotStatus {
  return {
    serverUrl: store.get('serverUrl'),
    loggedIn: !!accessToken || !!loadRefreshToken(),
    userName: store.get('userName') || null,
  };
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
      return { ok: false, error: errorMessage(data, `로그인에 실패했습니다. (HTTP ${status})`) };
    }
    applyTokens(data as TokenResponse);
    return { ok: true, data: getStatus() };
  } catch (e) {
    return { ok: false, error: networkError(e) };
  }
}

export function logout(): WinspotStatus {
  clearSession();
  return getStatus();
}

export async function apiGet<T = unknown>(path: string): Promise<WinspotResult<T>> {
  if (!/^\/api\/app\/[A-Za-z0-9/_-]+(\?[A-Za-z0-9=&_-]*)?$/.test(path) || path.startsWith('/api/app/auth/')) {
    return { ok: false, error: '허용되지 않은 요청입니다.' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!accessToken || accessExpiresAt - 30 <= nowSec) {
    if (!(await refreshAccess())) {
      return { ok: false, error: '로그인이 필요합니다.', needLogin: true };
    }
  }

  try {
    let res = await httpJson('GET', path, { token: accessToken! });
    if (res.status === 401) {
      accessToken = null;
      if (!(await refreshAccess())) {
        return { ok: false, error: '로그인이 만료되었습니다. 다시 로그인해 주세요.', needLogin: true };
      }
      res = await httpJson('GET', path, { token: accessToken! });
    }
    if (res.status !== 200) {
      return { ok: false, error: errorMessage(res.data, `요청에 실패했습니다. (HTTP ${res.status})`) };
    }
    return { ok: true, data: res.data as T };
  } catch (e) {
    return { ok: false, error: networkError(e) };
  }
}
