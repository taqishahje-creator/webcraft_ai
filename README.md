# Web-Craft AI: pattern-based OOP implementation (TypeScript)

> Full instructions, secrets handling and safe-running checklist: **SETUP.md**

## Quick start

```bash
npm install
cp .env.example .env # set ADMIN_EMAIL, ADMIN_PASSWORD and ADMIN_SESSION_SECRET first
npm run dev          # open http://localhost:3000
npm test             # unit tests using fake AIProvider / in-memory repository
```
The app uses the **offline mock AI** and an **in-memory database** unless configured otherwise. Before the first run,
configure one admin account and a session signing key in the ignored `.env` file.

## Switch to the real services
```bash
cp .env.example .env
```
| Variable | Effect |
|---|---|
| `GEMINI_API_KEY` | Uses real Gemini through `GeminiProvider` (get a key at aistudio.google.com). Empty = mock AI. |
| `GEMINI_MODEL` | Model id, default `gemini-2.5-flash`. Change it if Google retires that name. |
| `MONGODB_URI` | Uses real MongoDB, e.g. `mongodb://localhost:27017` or an Atlas URI. Empty = in-memory. |
| `PORT` | HTTP port, default 3000. |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Credentials for the sole admin account; no registration exists. |
| `ADMIN_SESSION_SECRET` | Private signing key (minimum 32 characters) for expiring admin sessions. |

The startup log shows which implementations were picked: `database=... ai=...`.

## HTTP API (private routes require the admin session cookie)
| Method + path | Facade call |
|---|---|
| `POST /api/admin/login` | signs the configured admin in using an HttpOnly session cookie |
| `GET /api/admin/session`, `POST /api/admin/logout` | check or end the admin session |
| `POST /api/generate` `{prompt, componentType?, style?}` | `GenerationService.generateComponent` |
| `POST /api/templates` `{title, specification}` | `TemplateService.createTemplate` |
| `GET /api/templates`, `GET/PUT/DELETE /api/templates/:id` | list / get / update / delete |
| `POST /api/templates/:id/publish` and `/unpublish` | publish lifecycle |
| `GET /api/templates/:id/preview` | render with the matching renderer |
| `GET /api/usage` | per-user generation credits and input/output token totals |
| `GET /api/design-starters` | curated page and component starters with rendered previews (admin session required) |
| `GET /api/public/templates`, `/api/public/forms` | public published template catalogs (no login) |
| `GET /api/embed/:id` | public, only PUBLISHED + PUBLIC templates |
| `GET /embed/:id` | shareable HTML page for a published template |

The studio infers pages, focused UI components, forms, navigation, themes, and
animations from the prompt. Its design copilot supports follow-up directions in
the current thread, and the challenge deck includes examples across every
supported output type. Thread history remains in the current page and is
cleared on reload or when starting a new thread. Preview generated work at
desktop, tablet, and mobile widths, and switch the output panel between its
specification and HTML source.
Every successful generation uses one credit; token usage is stored per user in
MongoDB (or in memory in the zero-setup demo). The sidebar shows credits and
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
- Restrict `EmbedService` allowed origins instead of `["*"]`.
- Add rate limiting on `/api/generate` (each call costs money with real Gemini).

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
| | Implementation | `MongoDatabaseService` |

## Layout
```
src/domain/       enums, models, errors          (Domain Model)
src/ai/           AIProvider, GeminiProvider, MockProvider, PromptBuilder, ComponentTypeRouter, ResponseParser
src/rendering/    ComponentRenderer + 4 renderers + RendererRegistry
src/validation/   SchemaValidator
src/persistence/  DatabaseService (interface) + MongoDatabaseService + InMemoryDatabaseService
src/services/     GenerationService, TemplateService, PreviewService, EmbedService, AuthService
src/container.ts  composition root (the only place concrete classes are chosen)
src/server.ts     Express HTTP layer       public/  demo web page       tests/  pattern tests
src/app/          Next.js route example (reference only)
```

## Guide rules enforced
- Facades are thin: `GenerationService` 5 collaborators, `TemplateService` 4.
- Only `GeminiProvider` imports `@google/genai`; only `MongoDatabaseService` imports `mongodb`.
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
