# Web-Craft AI: Setup, Secrets and Safe Running

## 1. Requirements
- Node.js 18 or newer (check with `node -v`), npm, and optionally git.
- NO database and NO API key are required to run. Both are optional upgrades.

## 2. Configure the admin and run
```bash
unzip webcraft-ai.zip && cd webcraft-ai
npm install
npm test
npm run dev         # open http://localhost:3000
```
Set the required admin credentials and session key in `.env` before starting. The app uses the offline mock AI and an in-memory database by default (data disappears when you stop the server).

## 3. What goes in `.env`
```bash
cp .env.example .env      # Windows PowerShell: copy .env.example .env
```
Set the three required `ADMIN_*` values before starting the server. The example file intentionally contains no credentials.
| Variable | Needed? | What it does |
|---|---|---|
| `ADMIN_EMAIL` | required | Email for the only administrator account. |
| `ADMIN_PASSWORD` | required | Password for the only administrator account. There is no public registration. |
| `ADMIN_SESSION_SECRET` | required | Random signing key, at least 32 characters; protects 8-hour HttpOnly sessions. |
| `GEMINI_API_KEY` | optional | Real AI. Create a key at https://aistudio.google.com -> "Get API key". Empty = mock AI. |
| `GEMINI_MODEL` | optional | Default `gemini-2.5-flash`. Change if Google retires the name. |
| `MONGODB_URI` | optional | Real database. Empty = in-memory. |
| `PORT` / `HOST` | optional | Default `3000` and `127.0.0.1` (this computer only). |
| `GENERATE_LIMIT_PER_MIN` | optional | Per-IP cap on AI calls (default 10). |

### Getting a MongoDB (pick one)
- **Atlas (free, cloud):** create a free M0 cluster at mongodb.com/atlas -> Database Access: add a user with a strong password -> Network Access: add your IP -> Connect -> Drivers -> copy the URI and replace `<password>`. It looks like `mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/`.
- **Local:** install MongoDB Community, then use `mongodb://localhost:27017`.
- If the password has special characters (`@ : / ?`), URL-encode them.
- The app creates its own collections and indexes on first start. You do not create tables.

After editing `.env`, restart the server. The startup log shows what was picked:
`[webcraft] database=MongoDB  ai=Gemini`

## 4. Keeping secrets out of git
`.gitignore` excludes `.env` and other environment files while keeping the safe `.env.example`. From the project root, verify before your first commit:
```bash
git init --initial-branch=main
```
In Windows PowerShell, check that the local file is ignored and the example remains available:
```powershell
git check-ignore -v .env
git status --short
git add .
git status --short
git ls-files | Select-String '(^|/)\.env($|\.)'
```
The final command should list `.env.example` only, never `.env` or other private environment files. Review the staged files, then create the first commit and add your hosting remote when ready:
```powershell
git commit -m "Initial project import"
git remote add origin <repository-url>
git push -u origin main
```
**If a key was ever committed or pushed:** deleting the file is NOT enough because it stays in history. Revoke or rotate the key immediately (Google AI Studio for Gemini; Atlas for the DB user), then create a new one.

Rules of thumb:
- Put real secrets only in `.env` (local) or your host's environment-variable settings (deployment).
- Never paste keys into code, README, screenshots, or chat.
- Gemini keys: restrict usage / set a spending cap in Google Cloud where possible.
- Atlas: use a dedicated DB user with a least-privilege role on one database, and never allow `0.0.0.0/0` in Network Access in production.

## 5. What is already safe by default
- Server listens on `127.0.0.1` only, so other devices on your network cannot reach it.
- AI route is rate-limited per IP; request bodies are capped at 100 KB.
- AI output is HTML-escaped by the renderers before display (XSS protection); previews run in a sandboxed iframe.
- Admin login is rate-limited and uses a signed, HttpOnly, SameSite=Strict cookie. There is no dev-login or registration endpoint.
- Every route except `/api/embed/:id` requires a logged-in user; ownership is checked on every template action; embed only serves PUBLISHED + PUBLIC templates.

## 6. Before putting it on the internet (NOT ready as-is)
1. Use a stronger unique admin password and signing secret before deployment; never use the development credentials on a public server.
2. Set `NODE_ENV=production` and `HOST=0.0.0.0` only behind HTTPS (reverse proxy or a platform such as Render/Railway/Fly).
3. Limit embed origins: in `src/container.ts` change `new EmbedService(db, preview)` to pass an allow-list, e.g. `["https://yoursite.com"]`.
4. Use a shared rate-limit store (Redis) if you run more than one server instance.
5. Keep `npm audit` clean and keep dependencies updated.
6. For Vercel's Node runtime, keep TypeScript output set to CommonJS in `tsconfig.json`; do not add `"type": "module"` to `package.json` without also configuring an ESM-compatible build.

## 7. Troubleshooting
| Symptom | Fix |
|---|---|
| `Cannot find module` | run `npm install` |
| Port already used | set `PORT=3001` in `.env` |
| `AIProviderError: Gemini request failed` | check the key, model name, quota/billing; the message is in the server log |
| Mongo connection error / timeout | check URI, password encoding, Atlas Network Access (your IP) |
| Admin session expires | Sign in again; sessions expire after eight hours. |
| 429 Too many requests | raise `GENERATE_LIMIT_PER_MIN` or wait a minute |

## 8. Project map
See `README.md` (pattern -> class table, HTTP API). `demo/webcraft-demo.html` is a standalone offline demo: just double-click it.
