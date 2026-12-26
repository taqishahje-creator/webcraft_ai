# Web-Craft AI: pattern-based OOP implementation (TypeScript)

> Full instructions, secrets handling and safe-running checklist: **SETUP.md**

## Quick start

```bash
cp .env.example .env          # set ADMIN_EMAIL, ADMIN_PASSWORD, POSTGRES_PASSWORD
docker compose up --build     # app + PostgreSQL (pgvector) -> http://localhost:3000
```
No Docker? `npm install && npm run dev` (in-memory database, offline mock AI) and `npm test`.
Without a Gemini key the app uses the offline mock AI and local embeddings; with `GEMINI_API_KEY` it uses Gemini for
generation **and** semantic embeddings. Full instructions: **SETUP.md**.

## What it does
- **AI design studio**: describe a page, form, navbar, card, theme or animation; get a validated spec and live preview.
  Every request is enriched by **retrieval-augmented generation**: the closest curated examples and your own saved
  designs (embedded in PostgreSQL/pgvector) are given to the model as quality references.
- **History**: every generation is stored per user and can be reopened.
- **Websites**: link your own domain, verify ownership (DNS TXT or meta tag), paste one `<script>` tag, then describe where
  a saved design should appear ("below the header"). It is served in a sandboxed iframe, only on your domain.
- **Google sign-up and sign-in** on `/signin` (accounts are created automatically; optional invitation-only mode), server-side revocable sessions, a **Users** admin page (suspend, reactivate, delete) and a **My account** page (usage, sign out everywhere, export and delete my data).
- **Publishing**: a page for your own designs with status, share link, embed code and one-click deploy to a linked website.
- **Requirements analysis**: paste or upload requirements, review, estimate story points, export CSV.

## HTTP API (private routes require the session cookie)
| Method + path | Purpose |
|---|---|
| `POST /api/admin/login`, `POST /api/firebase/session`, `GET /api/public-config` | administrator password login / Google sign-in (creates the account on first use) / sign-in page settings |
| `GET /api/admin/users`, `POST /api/admin/users/:id/suspend` / `reactivate`, `DELETE /api/admin/users/:id` | administrator user management |
| `GET /api/session`, `POST /api/logout`, `POST /api/logout-all` | current user, end this session, end all sessions |
| `POST /api/invitations`, `GET /api/invitations`, `POST /api/invitations/:id/revoke` | administrator invitation management |
| `GET /api/invitations/preview?token=`, `POST /api/invitations/accept` | public: redeem an invitation with a Google ID token |
| `POST /api/generate` `{prompt, componentType?, style?}` | generate (returns `spec`, `preview`, `usage`, `references`, `generationId`) |
| `GET /api/history`, `GET/DELETE /api/history/:id` | generation history |
| `POST /api/templates` `{title, specification, generationId?}`, `GET/PUT/DELETE /api/templates/:id` | saved designs |
| `POST /api/templates/:id/publish` / `unpublish`, `GET /api/templates/:id/preview` | publishing and preview |
| `GET /api/usage` | credits and token totals (and the optional credit limit) |
| `GET/POST /api/sites`, `POST /api/sites/:id/verify`, `POST /api/sites/:id/check-install`, `DELETE /api/sites/:id` | linked websites |
| `POST /api/sites/:id/deployments`, `PUT/DELETE /api/deployments/:id` | place designs on a verified site |
| `GET /api/sites/public/:siteKey/config` | used by `loader.js`; answers only the verified origin |
| `GET /embed/d/:deploymentId` | iframe content for a deployment (framing limited to the verified domain) |
| `GET /api/public/templates`, `/api/public/forms`, `GET /api/embed/:id`, `GET /embed/:id` | public published catalog and embed |
| `/api/requirements/...`, `POST /api/account/export-delete` | requirements workflow, data export and deletion |

The studio infers pages, focused UI components, forms, navigation, themes, and
animations from the prompt. Its design copilot supports follow-up directions in
the current thread, and the challenge deck includes examples across every
supported output type. Thread history remains in the current page and is
cleared on reload or when starting a new thread. Preview generated work at
desktop, tablet, and mobile widths, and switch the output panel between its
specification and HTML source.
Every successful generation uses one credit; token usage is stored per user in
PostgreSQL (or in memory in the zero-setup demo). The sidebar shows credits and
input/output tokens. Generated HTML can be copied directly from the studio.
Page imagery is selected automatically from public Unsplash image URLs; no
image URL input is required.

The Templates workspace contains complete page and component starters with live
previews. **Use** loads a starter into Studio without consuming a generation
credit; **Edit** opens a side-panel conversation and charges the normal credit
for each generated refinement. **Rename** stores a browser-local display name
without changing the shared starter. Edited versions can be sent to Studio and
saved to the library. Theme and motion starters render as visual previews as
well as generated HTML.

## Before production
- Use a strong, unique admin password and session secret, set `NODE_ENV=production`, and serve behind HTTPS.
- Follow the checklist in SETUP.md section 9 (hashed admin password, HTTPS, Firebase and Mailjet, backups).

Every source file starts with a header comment naming its **pattern, GoF participant role, layer and the management rules** it applies from the "Complete Design Patterns Guide".

## Pattern -> participant map

| Pattern | GoF participant | Class (file) |
|---|---|---|
| **Facade** | Facade | `GenerationService`, `TemplateService` (`services/`) |
| | Subsystem classes | `PromptBuilder`, `ComponentTypeRouter`, `ResponseParser`, `SchemaValidator`, `DatabaseService`, `PreviewService`, `AuthService` |
| **Strategy** (AI) | Strategy | `AIProvider` (`ai/AIProvider.ts`) |
| | ConcreteStrategy | `GeminiProvider` |
| | Context | `GenerationService` |
| **Strategy** (render) | Strategy | `ComponentRenderer` (abstract) |
| | ConcreteStrategy | `FormRenderer`, `NavbarRenderer`, `ThemeRenderer`, `AnimationRenderer` |
| | Context | `PreviewService` (+ `RendererRegistry` lookup) |
| **Adapter** | Target / Adaptee / Adapter | `AIProvider` / `@google/genai` SDK / `GeminiProvider` |
| **Builder** | Builder / Director / Product | `PromptBuilder` / `GenerationService` / prompt string |
| **Repository** | Repository contract | `DatabaseService` (interface) |
| | Implementations | `PostgresDatabaseService` (pgvector), `InMemoryDatabaseService` |
| **Strategy** (embeddings) | Strategy / ConcreteStrategy | `EmbeddingProvider` / `GeminiEmbeddingProvider`, `LocalEmbeddingProvider` |
| **Strategy** (email) | Strategy / ConcreteStrategy | `EmailService` / `MailjetEmailService`, `ConsoleEmailService` |

## Layout
```
src/domain/       enums, models, errors          (Domain Model)
src/ai/           AIProvider, GeminiProvider, MockProvider, PromptBuilder, ComponentTypeRouter, ResponseParser
src/rendering/    ComponentRenderer + 4 renderers + RendererRegistry
src/validation/   SchemaValidator
src/persistence/  DatabaseService (interface) + PostgresDatabaseService (+ migrations.ts) + InMemoryDatabaseService
src/services/     GenerationService, TemplateService, PreviewService, EmbedService, AuthService, SessionService,
                  InvitationService, DesignKnowledgeService (RAG), SiteService, PlacementService, UsageService, HistoryService
src/container.ts  composition root (the only place concrete classes are chosen)
src/server.ts     Express HTTP layer       public/  web app, loader.js (website snippet), invite page       tests/  pattern tests
src/app/          Next.js route example (reference only)
```

## Guide rules enforced
- Facades stay thin: `GenerationService` delegates retrieval to a `ReferenceRetriever` port; `TemplateService` to a `TemplateIndexer` port.
- Only the Gemini providers import `@google/genai`; only `PostgresDatabaseService` imports `pg`.
- `PromptBuilder` has no side effects and validates only in `buildPrompt()`.
- Services depend on interfaces, so they can be tested with fakes.
- Swap AI vendor or database by editing one line in `container.ts`.

Typecheck: `npm run typecheck`

## Continuous integration and delivery

- Every push or pull request targeting `main` runs the GitHub Actions CI workflow.
- CI installs dependencies with `npm ci`, runs TypeScript verification, executes all
  black-box/white-box/regression tests, and audits production dependencies.
- GitHub remains the source-control and CI gate. Vercel performs an independent
  production build and deploy for a verified `main` branch commit.
- The current production URL is
  [`https://webcraftai-nine.vercel.app/`](https://webcraftai-nine.vercel.app/).
- Production secrets are configured in Vercel, never in source or `.env.example`.
- Rollback is performed by redeploying or promoting the last known-good Vercel
  deployment; the process remains auditable by commit and deployment ID.

## Architecture and requirements dossier

The detailed architecture, design decisions, patterns, classes and interfaces, functional/non-functional requirements, UML class diagram, and activity diagrams are available in the [PDF report](docs/WebCraft-AI-Architecture-and-Requirements.pdf). The [editable HTML source](docs/WebCraft-AI-Architecture-and-Requirements.html) is included alongside it.
