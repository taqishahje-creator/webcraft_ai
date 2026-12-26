# Web-Craft AI: Setup, Secrets and Safe Running

## 1. Requirements
- **Docker** (recommended): Docker Desktop or Docker Engine with Compose v2. Nothing else to install.
- Or **Node.js 20+** and a PostgreSQL 14+ server with the `pgvector` extension.
- No database and no API key are needed to *try* the app: it falls back to an in-memory database, an offline mock AI and local embeddings.

## 2. Run with Docker (app + PostgreSQL + pgvector)
```bash
cp .env.example .env      # Windows PowerShell: copy .env.example .env
# edit .env: set ADMIN_EMAIL, ADMIN_PASSWORD and POSTGRES_PASSWORD (letters and digits only)
docker compose up --build
```
Open <http://localhost:3000> (set `APP_PORT` to change it). On plain `http://localhost` also set `COOKIE_SECURE=false`, because `NODE_ENV=production` (the compose default) makes cookies HTTPS-only.

Useful commands:
| Command | What it does |
|---|---|
| `docker compose up -d --build` | start in the background (rebuild after code changes) |
| `docker compose logs -f app` | follow the app log (look for `database=PostgreSQL`) |
| `docker compose exec db psql -U webcraft` | open a SQL shell |
| `docker compose down` | stop; **data stays** in the `pgdata` volume |
| `docker compose down -v` | stop **and delete all data** |

The schema is created and upgraded automatically at start-up (`src/persistence/migrations.ts`).

## 3. Run without Docker
```bash
npm install
cp .env.example .env     # set ADMIN_EMAIL and ADMIN_PASSWORD; optionally DATABASE_URL
npm run db:check         # only if DATABASE_URL is set: connects and applies migrations
npm run dev              # http://localhost:3000
npm test
```
Without `DATABASE_URL` data lives in memory and disappears when the server stops.

## 4. Environment variables (see `.env.example`)
| Variable | Needed? | What it does |
|---|---|---|
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | **required** | The single platform administrator. Use a hash for deployments: `npm run hash-password -- "long password"` and paste the `scrypt$...` value. |
| `DATABASE_URL` | recommended | `postgres://user:pass@host:5432/db`. Empty = in-memory. Needs the `vector` extension. |
| `POSTGRES_PASSWORD` | Docker only | Password for the bundled database. |
| `GEMINI_API_KEY` | optional | Real AI **and** real semantic embeddings. Empty = mock AI + local lexical embeddings. |
| `GENERATION_REFINE` | optional | `true` adds a second critique-and-improve AI pass (better output, about twice the tokens). |
| `FIREBASE_*` | for Google sign-in | `FIREBASE_PROJECT_ID` and a service account (`FIREBASE_SERVICE_ACCOUNT_JSON` or `_FILE`). The web config is in `public/firebase-config.js`. |
| `MAILJET_*` | optional | Sends invitation emails. Without it the admin copies the invitation link from the UI. |
| `APP_BASE_URL` | production | Public URL used in invitation links and website snippets. |
| `TRUST_PROXY` | behind a proxy | Number of proxies in front of the app, so per-IP limits see real clients (Vercel: automatic). |
| `USER_CREDIT_LIMIT` | optional | Lifetime generation credits per standard user (0 = unlimited). |
| `ALLOW_SIGNUP` | optional | `true` (default): anyone with a verified Google account gets an account automatically on first sign-in. `false`: invitation only. |
| `ALLOW_LOCAL_SITES` | optional | `true` (default): users can link sites running on their own computer (`localhost:5173`) with no verification, for building and testing. `false` disables it. |
| `COOKIE_SECURE` | optional | Defaults to true in production. `false` only for plain-HTTP localhost. |

## 5. Accounts, Google sign-in and user management
- **Sign-in page**: `/signin`. Everyone uses **Continue with Google**. The first time a Google account signs in, a new user is created automatically (set `ALLOW_SIGNUP=false` to make the app invitation-only instead).
- **Administrator**: signs in on the same page under *Administrator sign-in* with `ADMIN_EMAIL` / `ADMIN_PASSWORD`. The admin account never uses Google.
- **Users page** (administrator only): list of everyone with their activity, **Suspend / Reactivate** (suspending signs the user out everywhere) and **Delete** (removes the user and all their data).
- **My account** (everyone): profile, usage, *sign out on all devices*, and *download my data and delete my account*.
- **Invitations** (only shown when `ALLOW_SIGNUP=false`): the administrator invites a Google email; the invitee opens `/invite/<token>` and signs in with that same account.

Firebase setup: create a Firebase project, enable **Google** under Authentication > Sign-in method, make sure your domain is listed under Authentication > Settings > Authorized domains (`localhost` is there by default), put the web app config in `public/firebase-config.js`, and create a service account key for the server (`FIREBASE_SERVICE_ACCOUNT_FILE`, mounted into the container by `docker-compose.yml` from `firebase-service-account.json`). Never commit that key.

## 6. Putting a design on your own website
1. **My websites -> Link a website**, enter `yourcompany.com`.
2. Prove ownership with **either** a DNS TXT record (`_webcraft.yourcompany.com`) **or** a `<meta name="webcraft-site-verification">` tag on your home page, then click **Verify now**.
3. Paste the one-line snippet into your site once:
   `<script async src="https://YOUR-APP/loader.js" data-site="wc_..."></script>`
4. Pick a saved design and describe where it goes ("right below the header", "above the footer", "inside #pricing"). The placement is turned into CSS selectors (using your page's real structure when a Gemini key is set) and can be edited by hand. Choose which pages it appears on (`*`, `/`, `/blog/*`).

**Sites on your own computer:** enter `localhost:5173` (your dev server's address and port) instead of a domain. It is linked instantly with no verification, and the snippet points at this app's address (for example `http://localhost:3000/loader.js`). Paste it into your local site, reload, and your design appears where you placed it; edits you make in WebCraft show up on the next reload. This works only while both your site and WebCraft run on the same computer. For a live site you need a public address for WebCraft plus a verified domain.

The design is shown in a sandboxed iframe, only on your verified domain. Edits you make in WebCraft appear on your site automatically.

## 7. How the AI gets better at your requests
- **Design library** (`src/ai/designLibrary.ts`): hand-written, production-quality examples across every output type. They are embedded and stored in PostgreSQL (pgvector).
- **Retrieval**: for each prompt the closest examples (and *your own* saved designs) are retrieved and given to the model as references, so output follows a high quality bar.
- **Richer pages**: stats, pricing, testimonials, FAQ, layout variants and footer links.
- **Optional refine pass** (`GENERATION_REFINE=true`).
To teach it more, add entries to `designLibrary.ts`; they are re-embedded automatically at the next start. If you change embedding provider (for example by adding `GEMINI_API_KEY`) the library is re-embedded automatically; previously saved personal designs are used again after they are next saved.

## 8. Security defaults
- Server-side revocable sessions (random token in an HttpOnly, SameSite=Strict cookie; only its hash is stored). Sign-out really ends the session.
- Admin password can be a scrypt hash; login is throttled per IP and per account using a shared database counter (works across instances).
- Invitations (when sign-up is closed) require proof of the invited Google email, are single-use and expire. Suspended users are refused at sign-in and their sessions are ended.
- Strict Content-Security-Policy, HSTS (production), clickjacking protection, CSRF origin check, request size limits.
- Generated designs are escaped by the renderers, previewed in sandboxed iframes, and delivered with a locked-down CSP.
- Website ownership checks fetch user-supplied URLs through an SSRF-safe client (HTTPS only, private/loopback addresses refused at connection time).
- CSV exports neutralise spreadsheet formulas.
- Keep secrets only in `.env` (local) or your host's settings. **If a key was ever committed, revoke it** - deleting the file does not remove it from git history.

## 9. Before going live
1. Set `NODE_ENV=production`, `APP_BASE_URL`, a hashed `ADMIN_PASSWORD`, a strong `POSTGRES_PASSWORD`/`DATABASE_URL`, and serve behind HTTPS.
2. Do not publish the database port (remove the `ports:` entry of `db` in `docker-compose.yml`).
3. Configure Firebase (authorised domains) and Mailjet (verified sender domain).
4. Set `USER_CREDIT_LIMIT` if you pay for Gemini usage.
5. Back up the `pgdata` volume (or your managed database).
6. Vercel: set the same variables, use a managed Postgres with pgvector (Neon, Supabase), keep `DATABASE_MAX_CONNECTIONS` small. Vercel limits request bodies to about 4.5 MB, so set `MAX_UPLOAD_BYTES` below that for document uploads.

## 10. Troubleshooting
| Symptom | Fix |
|---|---|
| `POSTGRES_PASSWORD` error from compose | set it in `.env` |
| `pgvector extension is required` | use the `pgvector/pgvector` image or run `CREATE EXTENSION vector;` as a superuser |
| Cannot log in on `http://localhost` with Docker | set `COOKIE_SECURE=false` |
| `New sign-ups are closed` | `ALLOW_SIGNUP=false` is set: invite that email, or set it to `true` |
| `Google sign-in is not configured` | set `FIREBASE_PROJECT_ID` and a service account |
| `AIProviderError: Gemini request failed` | check key, model name, quota |
| 429 Too many requests | wait for the window or raise `GENERATE_LIMIT_PER_MIN` |
| Site verification keeps failing | DNS can take minutes; the meta tag must be in the home page HTML itself (not injected by JavaScript) |
