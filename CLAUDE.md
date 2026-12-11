# CLAUDE.md — my-stock

## 프로젝트 개요
- 폰에서 쓰는 관심종목 앱: 현재가, 볼린저밴드, AI 질문·추천. **조회 전용** — 주문·잔고 API는 쓰지 않는다.
- 자세한 설치 순서는 README.md.

## 구성과 배포 (사용자가 직접 하는 단계를 꼭 안내)
| 파일 | 배포 |
|---|---|
| `index.html`, `sw.js`, `manifest.webmanifest`, `icons/` | GitHub Pages. push 후 1~2분 뒤 자동 반영 |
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
