# TaskPoint 멀티플레이어 — 배포 가이드 🚀

## 아키텍처 (모두 무료!)

```
[taskpoint-web/index.html]  ←→  [taskpoint-server/]  ←→  [Supabase DB]
  Vercel (프론트엔드)           Render (백엔드)           (PostgreSQL)
```

---

## STEP 1: Supabase DB 세팅

1. https://supabase.com 접속 → 회원가입 → **New Project** 클릭
2. 프로젝트 이름 입력 (예: `taskpoint`) → 지역: `Northeast Asia (Seoul)` 선택
3. 프로젝트 생성 후 → 좌측 메뉴 **SQL Editor** 클릭
4. `schema.sql` 파일 내용을 전체 복사 → SQL Editor에 붙여넣기 → **Run** 클릭
5. **Settings → API** 메뉴에서 아래 두 값을 복사해 두기:
   - `Project URL` → SUPABASE_URL
   - `service_role` 키 → SUPABASE_SERVICE_KEY (⚠️ anon 키 아님!)

---

## STEP 2: 백엔드 GitHub 업로드

```bash
cd ~/Desktop/taskpoint-server
git init
git add .
git commit -m "initial commit"
# GitHub에서 새 private repo 만든 후:
git remote add origin https://github.com/YOUR_USERNAME/taskpoint-server.git
git push -u origin main
```

> ⚠️ `.env` 파일은 절대 GitHub에 올리지 마세요! (`.gitignore`에 이미 포함됨)

---

## STEP 3: Render 백엔드 배포

1. https://render.com 접속 → 회원가입 (GitHub으로 로그인 권장)
2. **New → Web Service** 클릭
3. GitHub 저장소 연결 (`taskpoint-server`)
4. 설정:
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Plan**: Free
5. **Environment Variables** 탭에서 아래 추가:

| Key | Value |
|-----|-------|
| `SUPABASE_URL` | Supabase Project URL |
| `SUPABASE_SERVICE_KEY` | Supabase service_role 키 |
| `JWT_SECRET` | 랜덤 문자열 (예: `openssl rand -hex 32` 결과) |
| `FRONTEND_URL` | `*` (일단 이렇게, 나중에 Vercel URL로 변경) |

6. **Create Web Service** 클릭 → 배포 완료까지 3~5분 대기
7. 배포된 URL 복사: `https://taskpoint-server-xxxx.onrender.com`

---

## STEP 4: 프론트엔드 URL 설정

`taskpoint-web/index.html` 파일에서 2번째 `<script>` 태그 안 상단:

```javascript
// 이 줄을 수정하세요:
const API_BASE = 'https://YOUR-APP.onrender.com'
// ↓ Render URL로 변경
const API_BASE = 'https://taskpoint-server-xxxx.onrender.com'
```

---

## STEP 5: 프론트엔드 Vercel 배포

**방법 A) Vercel CLI (터미널)**
```bash
npm install -g vercel
cd ~/Desktop/taskpoint-web
vercel
# 지시에 따라 배포 → URL 복사
```

**방법 B) GitHub Pages (완전 무료, 수동)**
```bash
cd ~/Desktop/taskpoint-web
git init
git add .
git commit -m "initial"
# GitHub에서 repo 만들고 push
git remote add origin https://github.com/YOUR_USERNAME/taskpoint-web.git
git push -u origin main
# GitHub repo Settings → Pages → Branch: main 선택 → Save
# 몇 분 후 https://YOUR_USERNAME.github.io/taskpoint-web 으로 접속 가능
```

---

## STEP 6: CORS 업데이트 (선택)

Render 백엔드 환경변수에서 `FRONTEND_URL`을 실제 Vercel/GitHub Pages URL로 변경:
```
FRONTEND_URL=https://taskpoint-web.vercel.app
```

---

## STEP 7: Keep-Alive 설정 (Render 무료 플랜 슬립 방지)

Render 무료 플랜은 **15분 비활성 시 슬립** → UptimeRobot으로 해결!

1. https://uptimerobot.com 접속 → 무료 가입
2. **Add New Monitor** 클릭
3. 설정:
   - Monitor Type: `HTTP(S)`
   - Friendly Name: `TaskPoint Server`
   - URL: `https://your-render-url.onrender.com/ping`
   - Monitoring Interval: `5 minutes`
4. 저장 → 이제 5분마다 서버를 깨워서 슬립 방지!

---

## 로컬 테스트 (배포 전)

```bash
# 1. .env 파일 만들기
cd ~/Desktop/taskpoint-server
cp .env.example .env
# .env 파일 편집해서 Supabase 키 입력

# 2. 의존성 설치 & 서버 시작
npm install
npm run dev

# 3. 프론트엔드 로컬 테스트
# index.html에서 API_BASE = 'http://localhost:3001' 으로 변경
# 아무 HTTP 서버로 열기:
cd ~/Desktop/taskpoint-web
npx serve . -p 8080
# http://localhost:8080 접속
```

---

## 사용법 요약

### 방 만들기
1. 회원가입 → 로그인
2. "방 만들기" → 이름 입력, 포인트 규칙 설정
3. 생성된 **6자리 코드**를 친구에게 공유

### 친구 초대
1. 친구는 회원가입 후 "코드로 참가"
2. 6자리 코드 입력 → 입장

### 경쟁하기
- 각자 오늘 탭에서 태스크 입력 & 완료 인증
- 🏆 랭킹 탭에서 실시간 순위 확인
- 이모지 반응 버튼으로 도발/응원!

---

## 데이터 구조

- **태스크**: 완전 개인 (다른 사람은 내 태스크 내용 못 봄)
- **포인트/랭킹**: 방별로 독립적
- **이모지**: 계정당 최대 20개

---

## 문제 해결

| 문제 | 해결 |
|------|------|
| 서버 연결 안 됨 | API_BASE URL 확인, Render 대시보드에서 서버 상태 확인 |
| 로그인 안 됨 | Supabase 연결 확인, 환경변수 확인 |
| 실시간 업데이트 안 됨 | 브라우저 콘솔에서 WebSocket 에러 확인 |
| 화면 하얗게만 나옴 | 브라우저 콘솔(F12) 확인 |
