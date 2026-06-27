# 테트리스 (로그인 + 관리자 승인)

이메일/비밀번호로 로그인하고, **관리자가 승인한 사용자만** 플레이할 수 있는 테트리스 게임입니다.
프런트엔드는 빌드 없는 정적 파일(HTML/JS), 인증·승인은 **Supabase**로 처리합니다.

## 구성

| 파일 | 역할 |
|------|------|
| `index.html` | 화면 마크업·스타일 (로그인/승인대기/게임/관리자) |
| `game.js` | 테트리스 엔진 (`window.TetrisGame.start/stop`) |
| `app.js` | 인증·화면 라우팅·관리자 승인 로직 |
| `config.js` | Supabase URL/anon 키 (직접 입력) |
| `supabase-schema.sql` | DB 테이블·트리거·RLS 정책 |

## 셋업 (최초 1회)

### 1. Supabase 프로젝트 생성
1. https://supabase.com 에서 새 프로젝트 생성 (tetris 전용).
2. **SQL Editor**에 `supabase-schema.sql` 전체를 붙여넣고 실행.
   - `tt_profiles` 테이블, 가입 트리거, 관리자 함수, RLS 정책이 생성됩니다.

### 2. 인증 설정
- **Authentication > Providers > Email** 활성화 확인.
- 가장 단순한 흐름을 원하면 **Authentication > Sign In / Providers** 에서
  **"Confirm email" 끄기** → 가입 즉시 "승인 대기" 상태가 됩니다.
  (켜 두면 이메일 인증 후 로그인 → 승인 대기 순서가 됩니다.)

### 3. 키 입력
`config.js` 를 열어 **Project Settings > API** 의 값으로 교체:
```js
window.TETRIS_CONFIG = {
  SUPABASE_URL: "https://xxxx.supabase.co",
  SUPABASE_ANON_KEY: "eyJ...(anon public key)",
};
```
> anon 키는 클라이언트 공개용이며 RLS로 보호되므로 커밋해도 안전합니다.

### 4. 최초 관리자 지정
1. 앱에서 본인 이메일로 **회원가입**.
2. Supabase **SQL Editor**에서 본인을 관리자로 승격:
```sql
update public.tt_profiles
set role = 'admin', approved = true
where email = '본인이메일@example.com';
```
3. 다시 로그인하면 **관리자 페이지**가 열립니다. 이후 가입자는 이 페이지에서 승인하세요.

## 실행

- **로컬 테스트**: `index.html` 더블클릭. (이메일 인증을 끈 경우 가장 매끄럽습니다.)
- **배포**: Netlify / Vercel 에 이 폴더를 그대로 정적 배포.
  배포 후 Supabase **Authentication > URL Configuration > Site URL** 에 배포 주소를 등록하면
  이메일 인증 링크가 올바르게 동작합니다.

## 사용 흐름

1. 사용자 회원가입 → "승인 대기중" 화면.
2. 관리자가 관리자 페이지에서 **승인** 클릭.
3. 사용자가 새로고침/재로그인 → 게임 플레이.

## 조작

| 키 | 동작 |
|----|------|
| ←/→ | 이동 |
| ↓ | 소프트 드롭 |
| ↑ / X | 회전 |
| Space | 하드 드롭 |
| Shift / C | 홀드 |
| P | 일시정지 |

모바일은 탭(좌/우 이동)·스와이프(위 회전, 아래 하드드롭)를 지원합니다.
