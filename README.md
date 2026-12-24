# WinSpot OMR Marker

한국 로또 6/45 OMR 마킹 용지에 자동으로 번호를 인쇄해 주는 Windows 데스크톱 앱.

조합 번호를 텍스트 파일로 받아 OMR 용지 셀에 정확히 떨어지는 검은 점으로 일괄
인쇄합니다. 5장 한 페이지 (A·B·C·D·E 5게임) 단위로 자동 배치되며, 게임별로
미세 조정이 가능해 다양한 프린터의 정렬 오차를 직접 보정할 수 있습니다.

🔗 **공식 사이트**: [winspot.kr](https://winspot.kr) — 로또 번호 분석·추천 서비스. 이
앱은 WinSpot 에서 생성한 추천 조합을 실제 OMR 용지에 출력하는 도구로 함께 사용
됩니다.

---

## 주요 기능

- **자동 마킹**: 1~45 번호 조합을 OMR 셀 중심에 정확히 인쇄 (1200 DPI 정수 픽셀)
- **5장 슬립 단위**: 조합 5개를 한 페이지로 자동 묶어 A·B·C·D·E 게임 칸에 배치
- **자동/반자동 체크**: 빈 게임 칸은 자동, 부분 채워진 칸은 반자동으로 표시
- **수동 입력**: 파일 없이 별도 창에서 번호를 직접 입력해 조합 추가. 1~6개 부분
  입력 시 반자동으로 자동 처리 (방향키 칸 이동 / `+` 버튼 Enter 로 행 추가)
- **그룹 번호 배지**: 파일 조합을 5행 단위로 묶어 우측에 번호 (`1`, `2`, `3`…) 표시.
  배지 클릭 시 해당 5행이 하이라이트되어 인쇄된 OMR 용지와 대조해 문제 시트를
  바로 식별 가능. 수동 입력 항목은 별도 `M` 배지로 묶여 파일 그룹 번호 정렬을 방해하지 않음
- **선택 인쇄**: 체크한 조합만 인쇄. 전체선택 체크박스 한 번으로 일괄 선택, 삭제
  시 확인 다이얼로그로 실수 방지
- **실측 기반 정렬**: 실제 스캔된 OMR 카드에서 게임별 best-fit 좌표 측정
  (col pitch 3.408~3.421mm, row pitch 6.360~6.384mm — 게임마다 다름)
- **2단계 미세 조정**: 게임 전체 평행 이동 + 게임 내 끝 셀 위치 보정
- **다중 인쇄 누적 오차 차단**: 용지 길이 0.1mm 단위 보정으로 연속 인쇄 시 밀림 방지
- **실시간 미리보기**: 실제 OMR 카드 이미지 위에 마크 위치를 오버레이로 표시
- **중복 방지**: 이미 인쇄 목록에 있는 조합은 순서가 달라도 빼고 추가하며, 뺀 개수를 모달로 알림 (한 파일 안의 반복 줄과 수동 입력은 그대로 둠)
- **WinSpot 분석 창** (WinSpot 계정 로그인 필요): 앱을 켜면 가장 먼저 열립니다. 로그인은 저장되어 다음부터는 바로 분석 화면이 나옵니다
  - **마킹 인쇄**: 고른 조합을 인쇄 목록에 추가하거나 상단 "마킹 인쇄"를 누르면 인쇄 창이 열립니다. 인쇄 창은 닫을 때까지 항상 앞에 있고, 닫아도 목록은 앱을 끌 때까지 남습니다. 분석 창을 닫으면 트레이로 들어가며, 완전히 끝내려면 트레이 아이콘을 오른쪽 클릭해 "종료"를 누릅니다. 서버에 연결할 수 없으면 로그인 화면에서 "로그인 없이 인쇄만 하기"로 열 수 있습니다
  - **주력 지표 브리핑**: AI 회차 브리핑(숫자 자동 대조), 지난 회차 복기 요약, 고정수 분석·통계 A/B/C·홀짝추세·지표가 겹치는 번호 카드
  - **AI 비서**: 대화로 유력수를 받고 번호판에서 조정(풀 → 고정 → 빼기), 통계지표로 채우기,
    홀짝추세 조건(홀짝만·저고만·홀짝+저고)으로 조합 생성, 1~5개만 고르면 반자동 조합(남는 자리는 `?`) → 인쇄 목록에 추가 (5개씩 번호 그룹, `AI` 표시). 고른 조합은 저장 위치를 골라 txt 파일로 저장 가능(한 줄에 한 조합, `1,2,3,4,5,6` 형식, 반자동은 고른 번호만). 대화·번호·조합 복사, 이번 달 AI 비용은 상단 메뉴에 표시
  - **심층 분석**: 주력 지표 3개(항상 포함, 고정수 분석은 6개 지표 중 다중 선택)에 더해 볼 카테고리(이월·연번·빈도·끝수 등 12개)와 일치 번호 개수(12·15·18·20개)를 고르면 AI가 종합해 일치 번호·엇갈리는 번호·조합 조건을 정리. 지난 회차도 그 직전까지의 데이터로 분석해 실제 추첨 결과와 비교(복습)
  - **복기**: 모든 지난 회차의 주력 지표 결과(AI 비용 없음), AI 제안·최종 조합·실제 인쇄 조합의 적중과 등수, 카테고리별 최근 100회 성적을 무작위 기대값과 비교
  - WinSpot에 로그인되어 있으면 인쇄한 조합이 복기용 인쇄 이력으로 자동 기록됩니다 (서버가 꺼져 있어도 인쇄는 그대로 됨)

---

## 설치 (사용자)

설치 파일 (`WinSpot OMR Marker-Setup-x.x.x.exe`) 을 실행하세요. 아직 공개 배포는 하지
않으므로 [`npm run dist`](#명령어) 로 직접 만들어 씁니다.

- 새 버전을 설치하기 전에 트레이 아이콘을 오른쪽 클릭해 "종료"로 앱을 완전히 끕니다
- 설치 파일에 코드 서명이 없어 Windows 가 "알 수 없는 게시자" 경고를 띄울 수 있습니다
  ("추가 정보 > 실행")
- 설치 위치를 사용자 폴더로 고르면 관리자 권한이 필요 없습니다
- 바탕화면·시작 메뉴 바로가기 자동 생성
- Windows 10/11 x64 지원

---

## 사용 방법

### 1. 조합 파일 준비

텍스트 파일 (UTF-8) 에 한 줄당 1~45 사이 서로 다른 번호를 **콤마(`,`)·공백·탭** 중
아무것으로나 구분해 적습니다.

```
1, 5, 12, 23, 34, 41
3 8 15 22 29 38
7,14 21
...
```

- 6개면 수동, 1~5개면 **반자동** 으로 인쇄됩니다 (해당 게임 칸의 반자동 체크박스 함께 마킹)
- 7개 이상, 숫자가 아닌 값, 범위 밖·중복 번호가 있는 줄은 무시되며 상태 표시줄에
  무시된 줄 수가 표시됩니다

### 2. 인쇄 흐름

1. 앱 실행 → 로그인 → 분석 화면 상단의 **‘마킹 인쇄’** → 인쇄 창에서 **‘파일 열기’** 로 조합 파일 선택 (또는 **‘수동 입력’** 으로 직접 입력 — 아래 참고).
   파일을 열어도 기존 목록은 지워지지 않고 뒤에 이어 붙으며, 이미 목록에 있는 조합은 빼고 추가합니다. 새로 시작하려면 **‘전체 삭제’** 를 먼저 누르세요
2. 좌측 리스트에서 인쇄할 조합 체크 — **‘전체선택’** 체크박스로 한 번에 선택 가능
3. **‘인쇄 설정’** 에서 프린터 선택 + 시험 인쇄로 위치 확인
4. **‘선택 인쇄’** → 체크한 조합만 5개씩 한 페이지로 자동 출력
5. 출력 후 셀에서 벗어난 마킹이 보이면 우측 그룹 번호 배지 클릭으로 해당 5행
   하이라이트 → 어느 시트가 문제인지 한눈에 식별

### 2-1. 수동 입력 (파일 없이 직접 추가)

오른쪽 버튼 패널의 **‘수동 입력’** 을 누르면 별도 창이 열립니다.

- 한 행에 1~45 사이 서로 다른 숫자를 **1~6개** 입력
- 6개 미만이면 **반자동** 으로 자동 처리 (해당 게임 칸의 반자동 체크박스가 함께 마킹됨)
- 칸 이동: <kbd>←</kbd> <kbd>→</kbd> 방향키
- 행 추가: 행 우측 `+` 버튼 클릭 또는 `+` 에 포커스 둔 채 <kbd>Enter</kbd>
- 행 삭제: 행 우측 휴지통 버튼
- **‘확인’** 누르면 조합 리스트 최상단에 추가되고 우측에 단일 `M` 배지로 묶여 표시
  (개수에 무관하게 하나의 그룹으로 표시되어 아래 파일 그룹의 5행 번호 정렬이
  유지됨)

### 3. 첫 사용 시 정렬 맞추기

OMR 용지 셀과 실제 인쇄 마크가 정확히 일치하도록 한 번만 보정해두면 됩니다.

1. **인쇄 설정** 창에서 **‘시험 인쇄’** 클릭 → 1장 출력
2. 실제 OMR 용지에 검은 점이 셀(타원) 안에 들어갔는지 확인
3. 어긋났다면 다음 표 참고해 설정 조정 → 다시 시험 인쇄
4. 맞으면 **‘저장’** — 이후 모든 인쇄에 자동 적용

| 증상 | 보정 항목 |
|------|-----------|
| 5게임 전체가 같은 방향으로 어긋남 | 전체 마크 위치 보정 |
| 한 게임(A·B·C·D·E 중 하나)만 어긋남 | 각 게임 위치 조정 |
| 첫 번호는 맞는데 끝 번호로 갈수록 어긋남 | 각 게임 간격 미세 조정 |
| 연속 인쇄 시 5장째가 점점 밀림 | 용지 길이 |
| 자동/반자동 표시가 어긋남 | 자동/반자동 표시 위치 |

모든 단위는 **0.1mm** (값 1 = 0.1mm). `+` = 미리보기 기준 오른쪽/아래.

### 4. 두꺼운 종이 뭉치 주의

30장 이상 한꺼번에 트레이에 올리면 픽업 롤러 압력 변동으로 시트마다 위치가
들쭉날쭉할 수 있습니다. **10~15장씩 나눠 인쇄** 를 권장합니다.

---

## 개발

### 환경

- Node.js 20+
- npm 10+
- Windows (빌드 타겟이 win-x64)

### 셋업

```bash
git clone https://github.com/Romeobluesky/mylotto-print-app.git
cd mylotto-print-app
npm install
```

### 명령어

| 명령 | 용도 |
|------|------|
| `npm run dev` | 개발 모드 (HMR + DevTools) |
| `npm run build` | `out/` 에 프로덕션 빌드 (electron 패키징 없음) |
| `npm run dist` | `release/` 에 NSIS 설치파일 (.exe) 생성 — 배포용 |
| `npm run dist:dir` | `release/win-unpacked/` 에 압축 풀린 폴더 — 빠른 테스트용 |
| `npm run typecheck` | TS 타입체크 (web + node) |

### WinSpot 서버와 함께 개발하기

분석 창은 WinSpot 서버의 `/api/app/*` 를 씁니다. Claude API 키는 서버에만 있고 이 앱에는 없습니다.

1. WinSpot(`mylotto-dashboard`) 폴더에서 `npm run dev -- -p 3001`
2. 이 앱에서 `npm run dev` → 로그인 화면의 서버 주소 `http://localhost:3001` 로 로그인
3. 운영에서는 서버 주소를 `https://winspot.kr` 로 바꿉니다

서버 API 형식을 호환되지 않게 바꾸면 서버 `APP_API_VERSION` 과 `electron/services/winspot.ts` 의
`SUPPORTED_API_VERSION` 을 함께 올립니다.

### 빌드 산출물

`npm run dist` 실행 후 `release/` 폴더에 다음 파일들이 생성됩니다 (버전은
[`package.json`](package.json) `version` 기준).

| 경로 | 용도 |
|------|------|
| `release/WinSpot OMR Marker-Setup-{version}.exe` | NSIS 설치파일 — 사용자 배포용 (≈ 80MB) |
| `release/WinSpot OMR Marker-Setup-{version}.exe.blockmap` | 차등 업데이트용 블록맵 (electron-builder 가 자동 생성) |
| `release/latest.yml` | 업데이트 매니페스트 (electron-builder 가 자동 생성) |
| `release/win-unpacked/` | 압축 해제된 앱 폴더 — 설치 없이 바로 실행 / 디버그용 |

> 현재 앱에는 자동 업데이트 기능 (electron-updater) 이 들어 있지 않습니다. blockmap 과
> latest.yml 은 빌드 시 함께 생성될 뿐이며, 새 버전은 설치파일을 다시 실행해 업데이트합니다.

`release/win-unpacked/WinSpot OMR Marker.exe` 를 직접 실행하면 설치 없이
앱을 띄울 수 있어 빠른 동작 검증에 유용합니다.

### 좌표 재측정

OMR 카드 이미지를 새로 스캔했거나 실측 좌표를 검증하고 싶을 때:

```bash
node scripts/verify-prd.mjs
```

`src/assets/lotto-omr-card.png` (2244×980, 11.811 px/mm) 의 셀 중심을 centroid
기반으로 측정하고 게임별 col/row pitch + 첫 셀 좌표를 출력합니다. 결과값은
[src/types/coordinates.ts](src/types/coordinates.ts) 에 반영.

---

## 기술 스택

- **Electron 31** — 데스크톱 셸 (main + preload + renderer)
- **React 18** + **Vite 5** — UI
- **TypeScript 5** — 전 영역 타입체크
- **Tailwind CSS** + **shadcn/ui** + **Radix UI** — 컴포넌트
- **electron-store** — 설정 영구 저장 (사용자 폴더)
- **electron-builder** + **NSIS** — Windows 설치파일 빌드

---

## 디렉토리 구조

```
electron/             Main process (Node)
  main.ts             진입점 (창 · 트레이, IPC)
  preload.ts          contextBridge 노출 API
  services/
    file-parser.ts    조합 파일 파싱
    print-renderer.ts 1200 DPI 정수 픽셀 SVG 생성 + CCW 90° 회전
    printer.ts        시스템 프린터 enumerate + 인쇄 실행
    store.ts          electron-store 스키마 + 마이그레이션
    winspot.ts        WinSpot 서버 통신 (로그인 토큰, API, AI 스트리밍)

src/                  Renderer (React)
  components/
    MainWindow.tsx       마킹 인쇄 창 (상단 정보 + 조합 리스트 + 버튼 패널)
    CombinationList.tsx  조합 리스트 + 그룹 번호 배지
    ButtonPanel.tsx      우측 버튼 패널
    SettingsView.tsx     인쇄 설정 + 미리보기
    ManualInputView.tsx  수동 입력 별도 창 (반자동 지원)
    MarkOverlay.tsx      미리보기 SVG 오버레이 (마크 위치 시각화)
    BriefingView.tsx     WinSpot 분석 창 (시작 화면: 로그인 · 브리핑 · 탭)
    LoginForm.tsx        로그인 화면
    UsageBadge.tsx       상단 이번 달 AI 비용
    ProfilePhoto.tsx     상단 프로필 사진 등록 · 삭제 (이 PC 에만 저장)
    AiAssistant.tsx      AI 분석 비서 (대화 · 번호판 · 조합 생성)
    ReviewView.tsx       복기 탭
    DeepAnalysisView.tsx 심층 분석 탭
    CategoryReviewCard.tsx 복기 탭의 카테고리별 성적
    analysis/ui.tsx      분석 창 공통 부품 (번호 공 · 카드 등)
    ui/                  shadcn/ui 컴포넌트, 확인 · 알림 모달(confirm-dialog)
  hooks/
    useCombinations.ts   조합 목록 · 중복 검사 · 선택 상태
    useSettings.ts       설정 로드
  ipc/
    client.ts         preload API 래퍼
  assets/
    lotto-omr-card.png  좌표 측정용 OMR 카드 이미지
  types/
    index.ts          AppSettings 외 공유 타입
    coordinates.ts    게임별 best-fit 셀 좌표 + cellPosition 등 헬퍼

resources/            앱 아이콘, OMR 카드 참조 이미지, 브랜드 이미지
scripts/
  run.mjs             ELECTRON_RUN_AS_NODE 해제 후 electron-vite 실행 (dev/preview)
  verify-prd.mjs      OMR 카드 셀 좌표 측정 · 검증
  measure-omr.mjs     게임별 첫 셀 위치 분석
```

---

## 라이선스

MIT — [LICENSE](LICENSE) 참조
