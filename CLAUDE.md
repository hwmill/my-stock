# CLAUDE.md — my-stock

## 프로젝트 개요
- 폰에서 쓰는 관심종목 앱: 현재가, 볼린저밴드, AI 질문·추천. **조회 전용** — 주문·잔고 API는 쓰지 않는다.
- 자세한 설치 순서는 README.md.

## 구성과 배포 (사용자가 직접 하는 단계를 꼭 안내)
| 파일 | 배포 |
|---|---|
| `index.html`, `ask.js`, `alerts.js`, `match.js`, `sw.js`, `manifest.webmanifest`, `icons/` | GitHub Pages. push 후 1~2분 뒤 자동 반영 |
| `worker.js` | Cloudflare Worker. **push만으로는 반영 안 됨** — 사용자가 대시보드 Edit code에 붙여넣고 Deploy |
| `apps-script/gemini-relay.gs` | Google Apps Script 웹앱(Gemini 중계). 고치면 사용자가 "배포 관리 → 새 버전" |

- 비밀값은 Cloudflare Secret과 Apps Script 스크립트 속성에만 둔다(이름은 README 참고).
- AI 모델은 무료 등급 유지가 원칙.
- 화면 설정·내 보유·메모는 폰 localStorage에 있다. 주소(origin)가 바뀌면 다시 입력해야 한다고 안내한다.
- Python으로 파일을 고칠 때 `str.replace`는 못 찾아도 조용히 넘어가므로 바뀐 개수를 반드시 확인한다.

## 작업 방식 (PC와 Claude Code 웹 공통)
- "진행" → 다음 단계 / "커밋 푸쉬" 또는 줄여서 **"고"** → 커밋하고 푸시. 사용자가 말하기 전에는 커밋·푸시하지 않는다.
- 사용자는 주로 폰에서 지시하고 결과를 폰 화면 캡처로 보여 준다. 답은 한국어로 짧게, 바뀐 점 → 확인 방법 → 할 일 순서.
- 사용자가 직접 할 일(재배포, Secret 입력, 설정 변경)은 응답 마지막에 번호 목록으로.
- 코드 주석, 커밋 메시지, README는 한국어. 커밋 메시지는 제목 + 글머리표 본문. 커밋 전에 키 형태 문자열이 없는지 확인한다.
- API 키·PIN·토큰은 채팅·코드·커밋에 넣지 않고, 채팅으로 받지도 않는다. 넣을 곳만 안내한다.
- 오류는 추측으로 고치지 말고 로그와 재현 방법부터 정리한다. 외부 서비스(Cloudflare·Google·GitHub) 문법은 지어내지 않고, 확인 못 하면 "확인 필요"로 보고한다.
- Claude Code 웹(claude.ai/code)에서도 작업한다. 배포는 main 기준이므로 작업이 브랜치에 있으면 main에 반영되기 전까지 배포되지 않는다고 알린다.

## 현재 상태 (2026-12-12)
### 한 것 (main 반영)
- D 종목 이름 검색
  - ＋ 종목에서 이름 · 초성 · 코드로 찾아 추가, ▲▼ 순서, ✕ 빼기. 저장 형식(`watch` 글)은 그대로
  - 전 종목 `stocks.json`(4,413개)은 `tools/make-stocks.py`가 한국투자 공개 종목 마스터에서 만든다
  - GitHub Action "종목 목록 갱신"이 매주 월 07:17 KST에 갱신(수동 실행 가능)
- A+B 점수표
  - 판단 재료 추가: 이평선 · RSI · MACD · 거래량 · 수급(외국인 · 기관) · PER/PBR · 시장(코스피 · 코스닥)
  - 코드 규칙으로 100점(규칙은 README "점수표")
  - AI 추천 맨 위 점수표, 상세 🧮 점수 카드. AI는 점수 근거를 설명
- E 앱 관심종목 가져오기
  - Worker `GET /kis-watch`(HHKCM113004C7 → C6), Secret `KIS_HTS_ID`
  - 고른 그룹의 없는 국내 종목만 추가
- 물어보기 · 중요한 변화 (2026-12-27, 쓰론 앱처럼 해 달라는 사용자 요청 1단계)
  - Worker `POST /chat` · `POST /changes`, 화면 `ask.js` · `match.js`. 규칙은 README "물어보기 · 중요한 변화"
  - 상세 화면 질문칸이 종목 검색칸과 id(`q`)가 겹쳐 직접 쓴 질문이 안 보내지던 것을 고침(`dq`)
  - 한국투자 재무 API(손익계산서 · 재무비율)는 실제 키에서 OPSQ0001 · 404로 실패(2026-12-27 사용자 화면). 서비스가 종료된 것으로 보임(확인 필요) → DART로 바꿀 것
  - 남은 후보: DART 실적 · 공시(무료 키 필요) · 미국 주식 · 거시 지표
- 폰 알림 (2026-12-27 사용자 결정: 조건 알림 + 아침 요약)
  - Worker `scheduled`(Cron) · `/alerts`, 화면 `alerts.js`, 받기 `sw.js`. Secret `VAPID_PRIVATE_KEY`, KV `alerts:cfg` · `alerts:state` · `alerts:log`
  - 매수 평균가 · 수량은 올리지 않음. 알림 글은 조건에 닿은 사실만(매수 · 매도 지시 금지)
- 확인: 가짜 KIS · AI 응답으로 실제 Worker 코드를 돌려서 함. 실제 시세 · 계정으로는 아직 확인 안 함

### 사용자가 할 일 (아직 확인 못 받음)
1. Cloudflare Worker에 최신 `worker.js` 붙여넣고 Deploy (A+B · E는 이걸 해야 동작)
2. Secret `KIS_HTS_ID` 추가 (앱 관심종목 가져오기용)
3. (C 모델 올리기) Text `GEMINI_MODEL`에 무료 flash 모델 이름. 이름은 Google AI Studio에서 확인(지어내지 않기)

### 확인 필요
- 코스닥 지수 업종코드를 `1001`로 넣음 → 코스닥 종목 판단 재료 "시장: 코스닥 …" 숫자로 확인
- 관심종목 조회 API가 모의투자 키(`KIS_ENV=mock`)에서도 되는지 공식 문서에 없음

### 다음에 할 만한 것
- 120일선 · 52주 고저: 일봉 1회 조회가 약 100개라 이어 받기 필요(호출 수 · Worker 요청 한도 확인)
- 작업은 이 저장소만 연 새 세션에서 한다(사용자 결정 2026-12-12)
