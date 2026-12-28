export const GAMES = ['A', 'B', 'C', 'D', 'E'] as const;
export type GameId = (typeof GAMES)[number];

export interface Offset {
  x: number;
  y: number;
}

export type Offsets = Record<GameId, Offset>;

export interface AppSettings {
  printer: string;
  offsets: Offsets;
  /**
   * 게임별 셀 피치 보정 (0.1mm 단위, 마지막 셀 시프트 기준).
   * `x`: col 7 이 col 1 대비 추가로 시프트할 거리 (전체에 1/6 분배해 col-pitch 에 반영).
   * `y`: row 7 이 row 1 대비 추가로 시프트할 거리 (전체에 1/6 분배해 row-pitch 에 반영).
   * `offsets` 가 게임 전체를 평행 이동시키는 반면, 이 값은 셀 간 간격(피치) 을 조정 —
   * 게임 내 셀 간 누적 드리프트(예: col 1 은 맞는데 col 7 만 어긋날 때) 보정용.
   */
  pitchOffsets: Offsets;
  /** 마킹 폭 (0.1mm) — 가로 길이. e.g. 20 = 2.0mm */
  markWidth: number;
  /** 마킹 높이 (0.1mm) — 세로 길이. e.g. 36 = 3.6mm */
  markHeight: number;
  /** 자동/반자동 체크박스 Y 좌표 (0.1mm) — 절대값 (페이지 상단 기준). X 는 각 게임 마지막 마킹 열에 자동 정렬. */
  checkboxOffsetY: number;
  /**
   * 상단 여백 (0.1mm) — paper view 기준 로고 아래쪽 padding.
   * 모든 마크(셀·체크박스 포함)를 이 값만큼 paper view 아래쪽으로 시프트한다.
   * 음수값도 허용 — 마크를 위쪽으로 시프트하여 leading-edge 쪽에 가깝게 인쇄.
   */
  topMargin: number;
  /**
   * 인쇄 용지 세로 길이 (0.1mm). 기본 1900 = 190.0mm.
   * 실제 OMR 용지가 ±0.5mm 다른 경우 사용자가 실측치로 보정.
   * 페이지마다 잘리는 위치가 정확히 맞아야 다중 인쇄 시 누적 오차가 0 이 됨.
   */
  paperHeight: number;
}

export interface PrinterInfo {
  name: string;
  displayName: string;
  isDefault: boolean;
}

export interface PrintResult {
  success: boolean;
  error?: string;
}

export interface OpenFileResult {
  canceled: boolean;
  filePath?: string;
  combinations: number[][];
  invalidLineCount: number;
}

/** 조합 파일 저장 결과. 저장 창에서 취소하면 canceled */
export type SaveFileResult =
  | { status: 'saved'; fileName: string }
  | { status: 'canceled' }
  | { status: 'error'; error: string };

export interface PrintPayload {
  combinations: number[][];
  settings: AppSettings;
}

export interface TestPrintPayload {
  settings: AppSettings;
}

export const DEFAULT_SETTINGS: AppSettings = {
  printer: '',
  offsets: {
    A: { x: 0, y: 0 },
    B: { x: 0, y: 0 },
    C: { x: 0, y: 0 },
    D: { x: 0, y: 0 },
    E: { x: 0, y: 0 },
  },
  pitchOffsets: {
    A: { x: 0, y: 0 },
    B: { x: 0, y: 0 },
    C: { x: 0, y: 0 },
    D: { x: 0, y: 0 },
    E: { x: 0, y: 0 },
  },
  markWidth: 20,
  markHeight: 36,
  checkboxOffsetY: 700, // PRD §5.4: landscape 상단 기준 70.0mm. X 는 각 게임 col 7 에 자동 정렬.
  topMargin: 0,         // 사용자가 시험인쇄 후 0.1mm 단위로 조정 (음수 허용)
  paperHeight: 1900,    // 190.0mm — 실측 보정 시 0.1mm 단위로 조정
};

/** 분석 창에서 인쇄 창으로 보내는 추가 요청 */
export interface PrintListRequest {
  id: number;
  groups: number[][];
}

export interface ApiBridge {
  openFile: () => Promise<OpenFileResult>;
  /** 저장 위치를 물어 조합을 한 줄에 하나씩 쉼표로 구분한 txt 로 저장한다 */
  saveCombinations: (groups: number[][], suggestedName: string) => Promise<SaveFileResult>;
  listPrinters: () => Promise<PrinterInfo[]>;
  print: (payload: PrintPayload) => Promise<PrintResult>;
  testPrint: (payload: TestPrintPayload) => Promise<PrintResult>;
  getSettings: () => Promise<AppSettings>;
  setSettings: (settings: AppSettings) => Promise<void>;
  openSettingsWindow: () => Promise<void>;
  closeSettingsWindow: () => Promise<void>;
  onSettingsChanged: (callback: (settings: AppSettings) => void) => () => void;
  openManualInputWindow: () => Promise<void>;
  closeManualInputWindow: () => Promise<void>;
  submitManualInput: (groups: number[][]) => Promise<void>;
  onManualInputSubmit: (callback: (groups: number[][]) => void) => () => void;
  winspotStatus: () => Promise<WinspotStatus>;
  winspotLogin: (serverUrl: string, username: string, password: string) => Promise<WinspotResult<WinspotStatus>>;
  winspotLogout: () => Promise<WinspotStatus>;
  /** 마킹 인쇄 창 열기 (이미 열려 있으면 앞으로) */
  openPrintWindow: () => Promise<void>;
  /** 마킹 인쇄 창 닫기 (숨기기만 하므로 조합 목록은 남는다) */
  closePrintWindow: () => Promise<void>;
  winspotSetPhoto: (photo: string | null) => Promise<WinspotResult<WinspotStatus>>;
  winspotGet: <T>(path: string) => Promise<WinspotResult<T>>;
  winspotGenerate: (req: WinspotGenerateRequest) => Promise<WinspotResult<WinspotGenerateResult>>;
  /** 회차 AI 브리핑 생성 (저장된 것이 있으면 그대로, force 면 다시) */
  winspotGenerateBriefing: (inning: number | null, force: boolean) => Promise<WinspotResult<WinspotBriefingResponse>>;
  /** 실제 인쇄한 조합을 복기용으로 기록 (로그인 상태일 때만) */
  winspotStartDeep: (inning: number | null, categories: string[], size?: number, presets?: string[]) => Promise<WinspotResult<WinspotDeepResponse>>;
  winspotRecordPrints: (combos: number[][]) => Promise<WinspotResult<{ inning: number; count: number }>>;
  /** 인쇄 목록에 넣은 최종 조합을 복기용으로 기록 */
  winspotRecordPicks: (req: WinspotPickRequest) => Promise<WinspotResult<{ id: number; inning: number }>>;
  /** 고른 조합을 winspot.kr 예상번호리스트에 저장 */
  winspotSaveMyNumbers: (req: WinspotSaveNumbersRequest) => Promise<WinspotResult<WinspotSaveNumbersResult>>;
  /** AI 대화 한 턴 시작. 이벤트는 onAiEvent 로 requestId 와 함께 온다 */
  aiChat: (requestId: string, message: string, conversationId: string | null) => Promise<void>;
  aiCancel: (requestId: string) => Promise<void>;
  onAiEvent: (callback: (requestId: string, event: WinspotAiEvent) => void) => () => void;
  /** 대화 제목을 AI 로 요약해 서버에 저장한다 (이미 요약했으면 그 제목) */
  aiSummarizeTitle: (conversationId: string) => Promise<WinspotResult<{ title: string | null }>>;
  aiDeleteConversation: (conversationId: string) => Promise<WinspotResult<{ deleted: true }>>;
  /** 인쇄 목록에 조합을 담고 마킹 인쇄 창을 연다. 이미 목록에 있어 뺀 것을 제외하고 실제로 추가한 개수를 돌려준다 */
  addToPrintList: (groups: number[][]) => Promise<number>;
  /** 인쇄 창: 창이 열리기 전에 담아 둔 조합을 가져온다. 부르고 나면 이후 조합은 onPrintListAdd 로 온다 */
  takePrintList: () => Promise<PrintListRequest[]>;
  /** 인쇄 창: 분석 창에서 보낸 조합 수신 */
  onPrintListAdd: (callback: (request: PrintListRequest) => void) => () => void;
  /** 인쇄 창: 요청마다 실제로 추가한 개수를 알린다 */
  reportPrintListAdded: (id: number, added: number) => void;
  copyText: (text: string) => Promise<void>;
}

declare global {
  interface Window {
    api: ApiBridge;
  }
}

/* ── WinSpot 서버 연동 ── */

export interface WinspotStatus {
  serverUrl: string;
  loggedIn: boolean;
  userName: string | null;
  /** 프로필 사진 data URL (이 PC 에만 저장) */
  photo: string | null;
}

export type WinspotResult<T> =
  | { ok: true; data: T }
  /** unavailable: 비밀번호 문제가 아니라 서버를 쓸 수 없는 상태 */
  | { ok: false; error: string; needLogin?: boolean; unavailable?: boolean };

export interface WinspotDraw {
  no: number;
  numbers: number[];
  bonus: number | null;
  date: string | null;
  firstWinAmount: string | null;
}

export interface WinspotLatestDraws {
  latestNo: number;
  nextNo: number;
  draws: WinspotDraw[];
}

export interface WinspotHotCool {
  inning: number;
  baseNo: number;
  presets: { key: string; name: string }[];
  hot: Record<string, number[]>;
  cool: Record<string, number[]>;
  consensus: number[];
  weak: number[];
  neutral: number[];
  numbers: {
    num: number;
    scores: Record<string, number>;
    hotIn: string[];
    coolIn: string[];
    gap: number;
    recent30Count: number;
  }[];
}

export interface WinspotSpecial {
  inning: number;
  baseNo: number;
  windowWeeks: number;
  a: number[];
  b: number[];
  c: number[];
}

export interface WinspotOddEvenPosition {
  position: number;
  prediction: {
    oddEven: '홀' | '짝';
    oddEvenConfidence: number;
    lowHigh: '저' | '고';
    lowHighConfidence: number;
    pattern: string;
  };
  majority: { oddEven: '홀' | '짝'; lowHigh: '저' | '고' };
  agree: boolean;
}

export interface WinspotOddEven {
  inning: number;
  baseNo: number;
  line: number;
  forget: number;
  windowSize: number;
  positions: WinspotOddEvenPosition[];
}

/* ── WinSpot AI ── */

export interface WinspotProposedNumbers {
  inning?: number;
  numbers: number[];
  reasons: { num: number; reason: string }[];
  replaced: { removed: number; added: number; reason: string }[];
}

export interface WinspotGeneratedCombo {
  numbers: number[];
  sum: number;
  ac: number;
  oddEven: { odd: number; even: number };
  /** WinSpot 점수 (0~100). 반자동 조합이거나 점수를 모르는 예전 서버면 없다 */
  point?: number;
}

export interface WinspotGenerateResult {
  inning: number;
  /** 예상번호생성 조건 세트로 만들었으면 그 세트 이름 */
  setName?: string;
  /** true 면 totalCombinations 는 전체가 아니라 무작위로 뽑아 검사한 수 */
  sampled?: boolean;
  poolSize: number;
  totalCombinations: number;
  passedCount: number;
  blockedBy: Record<string, number>;
  combinations: WinspotGeneratedCombo[];
}

export interface WinspotAiUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  requests: number;
}

export type WinspotAiEvent =
  | { type: 'start'; conversationId: string }
  | { type: 'text'; delta: string }
  | { type: 'tool'; name: string; label: string }
  | { type: 'numbers'; payload: WinspotProposedNumbers }
  | { type: 'combinations'; payload: WinspotGenerateResult }
  | { type: 'done'; usage: WinspotAiUsage }
  /** 앱이 스트림을 마쳤다는 신호 (서버가 아니라 메인 프로세스가 맨 마지막에 보낸다) */
  | { type: 'end' }
  | { type: 'error'; message: string; needLogin?: boolean };

/** AI 비서 대화 목록의 한 줄 (서버 DB 에 저장되어 어느 PC 에서나 같다) */
export interface WinspotConversationSummary {
  id: string;
  title: string;
  /** 마지막으로 대화한 시각 (ms) */
  updatedAt: number;
  /** 마지막으로 대화한 때의 추첨 회차. 예전 서버면 없다 */
  inning?: number;
}

export interface WinspotConversationList {
  conversations: WinspotConversationSummary[];
}

/** 지난 대화 내용. 중단하거나 실패한 답변은 서버에 남지 않는다 */
export interface WinspotConversationDetail {
  id: string;
  messages: { role: 'user' | 'assistant'; text: string; tools: string[] }[];
}

export type PositionRule = '선택' | '홀' | '짝' | '저' | '고' | '홀저' | '홀고' | '짝저' | '짝고';

export interface WinspotGenerateRequest {
  /** 생략하면 다음 회차 */
  inning?: number;
  pool: number[];
  count: number;
  fixed?: number[];
  positionRules?: PositionRule[];
  sumMin?: number;
  sumMax?: number;
  /** 점수 범위 (0~100) */
  pointMin?: number;
  pointMax?: number;
  /** 번호대별 개수 범위 5개 (단·십·이십·삼십·사십번대). null 이면 제한 없음 */
  zoneRanges?: ({ min: number; max: number } | null)[];
  /** 이월·연번·동끝·전멸·자리별 범위 조건 */
  conditions?: WinspotComboCondition[];
}

export interface WinspotComboCondition {
  kind: string;
  min: number;
  max: number;
}

/* ── WinSpot 복기 (3단계) ── */

export interface WinspotSaveNumbersRequest {
  /** null 이면 다음 추첨 회차 */
  inning: number | null;
  /** 그룹명. null 이면 서버 기본값(Lotto Studio) */
  group: string | null;
  combos: number[][];
}

export interface WinspotSaveNumbersResult {
  inning: number;
  group: string;
  saved: number;
  /** 그 회차에 이미 있어 건너뛴 수 */
  skipped: number;
}

export interface WinspotPickRequest {
  inning: number | null;
  label: string | null;
  pool: number[];
  combos: number[][];
}

export interface WinspotReviewCombo {
  numbers: number[];
  match: number | null;
  bonusMatch: boolean | null;
  rank: number | null;
}

export interface WinspotReviewRound {
  inning: number;
  drawn: { numbers: number[]; bonus: number | null; date: string | null } | null;
  ai: {
    label: string | null;
    createdAt: string;
    proposalCount: number;
    /** 추첨 뒤에 받은 연습용 제안. 평균에 넣지 않는다 */
    practice?: boolean;
    numbers: number[];
    hits: number[] | null;
    hitCount: number | null;
    expected: number;
    base: { numbers: number[]; hits: number[] | null; hitCount: number | null } | null;
  } | null;
  picks: {
    id: number;
    label: string | null;
    createdAt: string;
    /** 추첨 뒤에 추가한 조합. 평균에 넣지 않는다 */
    practice?: boolean;
    pool: number[];
    poolHits: number[] | null;
    poolHitCount: number | null;
    combos: WinspotReviewCombo[];
  }[];
  prints: { id: number; createdAt: string; practice?: boolean; combos: WinspotReviewCombo[] }[];
}

export interface WinspotReview {
  latestNo: number;
  nextNo: number;
  summary: {
    drawnInnings: number;
    ai: { innings: number; avgSize: number | null; avgHits: number | null; avgExpected: number | null; avgBaseHits: number | null } | null;
    picks: { combos: number; avgMatch: number | null; expectedMatch: number; prizes: Record<string, number> } | null;
    prints: { combos: number; avgMatch: number | null; expectedMatch: number; prizes: Record<string, number> } | null;
  };
  rounds: WinspotReviewRound[];
}

/** 지난 회차의 주력 지표 결과 (AI 미사용, 그 회차 직전까지의 데이터로 계산) */
export interface WinspotPastRound {
  inning: number;
  numbers: number[];
  date: string | null;
  /** 계산할 데이터가 부족한 초기 회차는 null */
  indicators: {
    signals: { id: string; label: string; numbers: number[]; hits: number[]; expected: number }[];
    oddeven: { position: number; oddEven: '홀' | '짝'; lowHigh: '저' | '고'; oddEvenHit: boolean; lowHighHit: boolean }[];
  } | null;
}

export interface WinspotPastRounds {
  latestNo: number;
  rounds: WinspotPastRound[];
  /** 더 보기에 쓸 before 값. 더 없으면 null */
  nextBefore: number | null;
}

/* ── WinSpot AI 회차 브리핑 ── */

export interface WinspotBriefingContent {
  headline: string;
  hotcool: { comment: string; highlights: { num: number; kind: 'hot' | 'cool'; preset: string | null; preset_count: number | null }[] };
  special: { comment: string; highlights: { num: number; group: 'A' | 'B' | 'C' }[] };
  oddeven: { comment: string; pattern: string[] };
  watch: string[];
}

export interface WinspotBriefing {
  id: number;
  inning: number;
  content: WinspotBriefingContent;
  verified: boolean;
  issues: string[];
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  attempts: number;
  createdAt: string;
}

export interface WinspotBriefingResponse {
  inning: number;
  briefing: WinspotBriefing | null;
  generating: boolean;
  aiReady: boolean;
}

/* ── WinSpot 심층 분석 ── */

export interface WinspotCategory {
  key: string;
  name: string;
  /** combo = 조합을 거르는 카테고리, number = 번호를 고르는 카테고리 */
  use: 'combo' | 'number';
  desc: string;
}

export interface WinspotDeepContent {
  headline: string;
  agree: { num: number; evidence: string[]; reason: string }[];
  conflict: { num: number; support: string[]; oppose: string[]; reason: string }[];
  conditions: (WinspotComboCondition & { label: string; reason: string; randomPct: number | null })[];
  position_rules: PositionRule[];
  position_reason: string;
  notes: { category: string; note: string }[];
  totalCombinations: number | null;
  passedCount: number | null;
  /** 고른 일치 번호 개수. 근거가 모자라면 agree 가 더 적을 수 있다 (예전 분석에는 없음) */
  size?: number;
  /** 고른 고정수 지표. 없으면 전체 (예전 분석) */
  presets?: string[];
  /** 추첨이 끝난 뒤에 만든 복습 분석 */
  practice?: boolean;
}

export interface WinspotDeepAnalysis {
  id: number;
  inning: number;
  categories: string[];
  content: WinspotDeepContent;
  verified: boolean;
  issues: string[];
  model: string | null;
  attempts: number;
  createdAt: string;
}

interface WinspotDeepScore {
  size: number;
  hits: number[];
  expected: number;
}

/** 심층 분석과 실제 추첨 결과 비교 */
export interface WinspotDeepResult {
  /** 보너스 번호는 분석에서 제외하므로 다루지 않는다 */
  draw: { numbers: number[]; date: string | null };
  agree: WinspotDeepScore;
  conflict: WinspotDeepScore;
  winners: { num: number; place: 'agree' | 'conflict' | 'none'; signals: string[] }[];
  signals: { id: string; size: number; hits: number; expected: number }[];
  conditions: { kind: string; label: string; min: number; max: number; value: number; passed: boolean }[];
  positions: { position: number; rule: string; num: number; passed: boolean }[];
}

export interface WinspotDeepResponse {
  inning: number;
  /** 다음 추첨 회차 / 분석할 수 있는 가장 이른 회차 */
  nextNo: number;
  minInning: number;
  /** otherInning: 다른 회차를 분석하는 중이면 그 회차 */
  job: { running: boolean; elapsedSec: number; error: string | null; otherInning: number | null };
  analysis: WinspotDeepAnalysis | null;
  /** 추첨이 끝난 회차를 분석했을 때만 온다 */
  result: WinspotDeepResult | null;
  /** 반대로 보기: AI 가 고르지 않은 번호 중 근거가 적은 순 (예전 서버는 보내지 않는다) */
  opposite?: { num: number; evidence: string[] }[] | null;
  history: { inning: number; practice: boolean; size: number; hits: number; expected: number }[];
  aiReady: boolean;
  categories: WinspotCategory[];
  /** 고를 수 있는 일치 번호 개수 (예전 서버는 보내지 않는다) */
  sizes?: number[];
  /** 고정수 분석 지표 (예전 서버는 보내지 않는다) */
  presets?: { key: string; name: string; desc: string }[];
  groups: { id: string; label: string }[];
}

export interface WinspotCategoryReview {
  latestNo: number;
  fromNo: number;
  rounds: number;
  rows: {
    id: string;
    category: string;
    label: string;
    type: 'numbers' | 'range';
    rounds: number;
    avgSize: number | null;
    actual: number;
    expected: number;
    z: number;
    verdict: 'chance' | 'above' | 'below';
  }[];
}

/* ── WinSpot AI 사용량 ── */

export interface WinspotUsage {
  month: string;
  chat: { turns: number; costUsd: number };
  briefing: { count: number; costUsd: number };
  deep?: { count: number; costUsd: number };
  totalUsd: number;
  totalKrw: number;
  krwPerUsd: number;
  note: string;
}
