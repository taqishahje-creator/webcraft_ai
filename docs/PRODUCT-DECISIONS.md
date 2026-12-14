# WebCraft AI — Product Decisions and Delivery Plan

**Status:** Planning baseline; implementation has not started
**Last updated:** 13 December 2026

This document records the product decisions confirmed so far, separates them
from recommendations that still need approval, and lists the inputs needed
before implementation. It is intended to keep the current design-studio
product and the proposed requirements-analysis product aligned without
claiming unfinished work is already implemented.

## 1. Confirmed decisions

| ID | Decision | Status | Consequence |
|---|---|---|---|
| D-01 | Complete the current AI design studio and also include NLP requirements analysis and Agile effort estimation. | Confirmed | The NLP/Agile capability is a new product module, not a feature already present in the design studio. |
| D-02 | Support multiple users. | Confirmed | Replace the fixed single-admin identity and enforce user-level data isolation throughout the API and persistence layer. |
| D-03 | Use invite-only onboarding for the initial multi-user release. | Confirmed | Do not expose open self-registration; invitations are administrator-issued, single-use and expire after 7 days. |
| D-04 | Let users provide requirements as pasted text and uploaded files. | Confirmed | Build both text submission and file ingestion using the selected PDF, DOCX, TXT and Markdown formats and provisional upload limits. |
| D-05 | No historical Agile estimation dataset is currently available. | Confirmed | Do not claim a trained estimator or estimate its accuracy yet. First define data collection and use a transparent human/rule-based baseline if estimation is needed earlier. |
| D-06 | Target public deployment on Vercel. | Confirmed | Validate the current Express application against Vercel's runtime and routing model before relying on its current server entry point. |
| D-07 | Give each user an individual private workspace for the first release. | Confirmed | Private projects, templates, requirements and usage belong to one user. Team-shared workspaces are deferred unless added to the approved scope later. |
| D-08 | Only the platform administrator can invite users in the first release. | Confirmed | User invitations provide controlled onboarding; regular users cannot invite additional accounts. |
| D-09 | Use two first-release roles: platform administrator and standard user. | Confirmed | Add only the authorization distinction needed for invite management and user-owned workspaces; defer reviewer/custom roles. |
| D-10 | Invitations are single-use and expire after 7 days. | Confirmed | An unused or consumed link cannot create another account; an administrator may issue a replacement invitation. |
| D-11 | Use Firebase Authentication as the managed identity provider. | Confirmed | Firebase owns sign-in and account recovery; the application must verify Firebase tokens and map each Firebase UID to its own user record. |
| D-12 | Use MongoDB Atlas for durable application persistence. | Confirmed | Configure a production Atlas project and credentials; retain the in-memory repository only for local/test use. |
| D-13 | Try Mailjet's free tier first for invitation email delivery. | Selected to verify | Its official plan lists 6,000 emails/month, capped at 200/day, with API/SMTP access. Confirm Pakistan account eligibility and sender-domain verification before implementation; re-check current limits at setup. |
| D-14 | Register a custom domain that the project owner controls for Vercel and invitation email. | Confirmed; purchase deferred | Keep the current `vercel.app` URL as a temporary address. Do not purchase a domain until its cost is explicitly approved; production sender authentication depends on a domain whose DNS the owner controls. |
| D-15 | No preferred domain suffix; compare available names and renewal costs before choosing. | Confirmed | Recommend a suitable available domain later; do not assume `webcraftai.com` or any other name is available. |
| D-16 | Support PDF, DOCX, TXT and Markdown uploads for the first requirements-analysis release. | Confirmed | Implement safe extraction for these formats; OCR for scanned PDFs and file limits are decided separately. |
| D-17 | Accept searchable/text-based PDFs only; defer OCR for scanned PDFs. | Confirmed | Reject or clearly explain when a PDF contains no extractable text; do not silently return an empty analysis. |
| D-18 | Set provisional upload limits: 10 MB per file, at most 3 files per analysis, and at most 25 PDF pages. | Confirmed; validate against hosting limits | These are first-release caps and may be adjusted after representative documents and the Vercel/object-storage path are reviewed. |
| D-19 | Support English and Urdu requirements; defer Roman Urdu/code-mixed input. | Confirmed | NLP prompts, extraction quality checks and user-facing explanations must cover English and Urdu; code-mixed language is not promised in the first release. |
| D-20 | Allow third-party AI processing of requirements only with explicit user notice/consent and after provider terms/retention review. | Confirmed | The provider, model, processing region, retention policy and cost controls remain to be selected before confidential documents are processed. |
| D-21 | Evaluate Gemini first for requirements analysis, reusing the existing AI adapter. | Selected for evaluation | This is not authorization to send real project documents yet; verify terms/retention, select a model, set a budget and evaluate English/Urdu quality before release. |
| D-22 | Keep AI-extracted requirements as drafts until the user reviews and explicitly approves them. | Confirmed | Provide a human review/edit step; do not treat unreviewed output as the project's accepted requirements. |
| D-23 | Retain uploaded source files, extracted requirements and analysis history until the user deletes them. | Confirmed | Preserve source traceability; provide clear deletion behavior and account for retained data in storage, backups and any provider-side retention commitments. |
| D-24 | Classify requirements as functional, non-functional or constraint; flag uncertainty separately. | Confirmed | Use the simplest taxonomy for the first release and avoid presenting uncertainty as a requirement type. |
| D-25 | Flag ambiguous, duplicate and conflicting requirements for human review; do not silently merge or resolve them. | Confirmed | Preserve each item and its source references until a user reviews and resolves the issue. |
| D-26 | Export reviewed requirements as CSV in the first release. | Confirmed | Keep exports portable and defer direct Jira/GitHub integrations unless separately approved. |
| D-27 | Use Fibonacci story points (1, 2, 3, 5, 8, 13) as the initial Agile estimation scale. | Confirmed | Estimates must be labeled as recommendations until a validated historical-data model is available; estimation method and quality criteria remain open. |
| D-28 | Produce initial story-point suggestions with a transparent rubric-based baseline and require user review. | Confirmed | Do not present pre-data estimates as trained-model output; the rubric factors and evaluation criteria remain to be defined. |
| D-29 | Attach story-point recommendations to each reviewed requirement. | Confirmed | Feature/project roll-ups can be considered later; do not imply that individual requirements are automatically well-formed Agile stories. |
| D-30 | Base story-point suggestions on scope/complexity, uncertainty/novelty, dependencies/integration and testing/validation effort; keep business priority separate. | Confirmed | The rubric estimates relative effort, not product value or business priority; calibration and quality criteria remain to be validated. |
| D-31 | Prefer free tiers and low-resource solutions; do not incur paid charges or overages without explicit approval. | Confirmed | Avoid OCR, model training and self-hosted large models in the MVP. Enforce service/request limits, never auto-upgrade, and stop accepting new work at a free-tier quota rather than silently deleting retained data or charging. |
| D-32 | Provide self-service export of a user's data and self-service account deletion. | Confirmed | Deletion must cover the user's stored projects and analysis data; define backup and third-party deletion behavior before release. |

These choices describe the intended direction, not a promise that every
capability will be included in the first release. The release acceptance
criteria and sequencing are still to be agreed.

## 2. Current implementation baseline

The architecture dossier marks design-studio requirements FR-01 through FR-10
as implemented, FR-11 (durable persistence) as partial, and FR-12
(requirements analysis and Agile estimation) as not implemented. See
[the architecture and requirements dossier](./WebCraft-AI-Architecture-and-Requirements.html).

Relevant current-state facts:

- The application has a single environment-configured administrator and no
  registration flow. `container.ts` maps authenticated requests to one fixed
  user ID; the current `User` model has no organization or external identity
  fields.
- The database contract and MongoDB adapter exist, but the application uses
  in-memory storage when `MONGODB_URI` is unset. In-memory data does not survive
  a process restart.
- The HTTP entry point starts a long-running Express listener. Vercel routing,
  function packaging, and deployment configuration need to be verified.
- The current Vercel URL provided is
  [`https://webcraftai-nine.vercel.app/`](https://webcraftai-nine.vercel.app/).
  It is a Vercel subdomain, not confirmation of a custom domain whose DNS
  records the project owner controls for Mailjet authentication.
- The requirements/Agile module, historical-data collection, and file-upload
  ingestion do not exist yet.
- Generated forms are currently visual prototypes; their sample submit
  behavior does not authenticate end users or persist submissions.

Implementation references: [`src/container.ts`](../src/container.ts),
[`src/server.ts`](../src/server.ts),
[`src/domain/models.ts`](../src/domain/models.ts),
[`src/persistence/DatabaseService.ts`](../src/persistence/DatabaseService.ts),
[`src/persistence/MongoDatabaseService.ts`](../src/persistence/MongoDatabaseService.ts),
and [`README.md`](../README.md).

## 3. Recommendations awaiting approval

These are recommended defaults based on the confirmed scope. They are **not**
confirmed decisions, except where a decision below is explicitly marked as
selected for verification.

| Topic | Recommended starting point | Why approval is needed |
|---|---|---|
| Uploaded files | Store uploads in object storage, not on a Vercel function's local filesystem. | Choose a secure free tier with suitable limits and deletion behavior; stop new uploads at quota rather than incur charges or remove user data. |
| Firebase identity integration | Verify Firebase ID tokens on the server and map the Firebase UID to a user record; assign platform-admin privileges server-side. | Firebase project, authorized domains and service credentials still need setup. |
| MongoDB Atlas configuration | Reuse the existing MongoDB adapter with an Atlas deployment. | Atlas project/region, network access, database user, backups/retention and production secrets still need configuration. |
| NLP output | Return structured requirements with source references, classification, confidence/uncertainty and a human review/edit/approval step; flag ambiguous, duplicate and conflicting items for review; export reviewed requirements as CSV. | The review flow, initial taxonomy, issue-handling policy and CSV export are confirmed; confidence semantics still need product acceptance criteria. |
| Effort estimates before training data | Present a transparent, user-reviewed rubric-based baseline; label estimates as recommendations. | The Fibonacci scale, per-requirement unit, baseline approach and effort factors are confirmed; calibration and quality criteria still need validation. Do not train or host a model in the MVP. |
| Trained estimator | Collect consented, representative historical items and outcomes, then evaluate a model before enabling it. Keep data separated by organization. | Data quality, quantity, ownership, evaluation metric and minimum acceptance threshold are unknown. |
| Public-service controls | Restrict embed origins, use low-cost/free rate limiting, and define session revocation, monitoring and backup procedures. | Verify that controls work with serverless instances; do not rely on per-process memory for a global limit or add a paid service without approval. |

### Invitation email provider comparison

Provider details below were checked against official pricing pages on
13 December 2026. Free-plan limits can change; re-check them before launch.

- **Mailjet — selected to try first:** its free plan lists 6,000 emails per
  month with a 200-email daily cap, API/SMTP access, and no credit card required
  at signup. See [Mailjet pricing](https://www.mailjet.com/pricing/).
- **Zoho CPaaS Email — possible fallback:** the first 10,000-email credit is
  free and valid for six months; the page says email is available across all
  regions. This is a one-time credit, not a recurring monthly free quota. See
  [Zoho CPaaS pricing](https://www.zoho.com/cpaas/pricing.html).
- **MailerSend — alternative:** its free plan lists 500 emails per month,
  Email API/SMTP relay and one sending domain. See
  [MailerSend pricing](https://www.mailersend.com/pricing).

These pages do not establish that a Pakistan-based customer will pass account
registration/approval. Being able to send to Pakistani recipients is not proof
that account signup, phone verification, billing or sender-domain approval
will work from Pakistan. Verify those steps with the selected provider before
committing implementation to it.

### Cost and resource guardrails

- Prefer current free tiers for Vercel, Firebase, MongoDB Atlas, object
  storage, Gemini API usage and transactional email, subject to security,
  privacy and capacity checks.
- Add explicit per-user and system limits. When a free quota is exhausted,
  pause the affected operation and explain the limit; do not silently upgrade,
  incur overages or delete retained user content.
- Use the smallest Gemini API model that passes English/Urdu quality and
  privacy checks. Do not use a self-hosted model, OCR service or trained
  estimator in the MVP.
- A custom domain has a registration and renewal cost. Keep the existing
  Vercel subdomain until the user approves that expense or an eligible
  no-cost alternative is verified. Mailjet production sender authentication
  may therefore remain blocked.

## 4. Decisions still required

Resolve these before the dependent implementation phase. If undecided, use the
recommended default only after the product owner approves it.

### Accounts and organizations

- Can a Pakistan-based account be registered/approved with Mailjet, and can the chosen sending domain be authenticated?
- Approve a domain purchase budget, or defer the custom domain and production Mailjet sender setup.
- Which Firebase project, authorized domains and account-recovery settings should be configured?

### Requirements input and privacy

- Which Gemini model/free quota, processing region and retention terms meet the
  privacy and quality requirements?

### Analysis workflow

- Define confidence/uncertainty semantics and acceptance criteria for analysis quality.

### Agile estimation

- Identify the future historical-data source/export and the fields available.
- Decide what historical records may be used, how to remove sensitive data, and
  which organization owns each record.
- Agree on model evaluation and the minimum quality required before showing
  model-generated estimates. Until then, retain human review and show
  uncertainty.

### Existing design-studio behavior

- Confirm whether generated forms remain prototypes or need secure submission
  storage, notification and spam controls.
- Confirm whether generation credits are informational usage counters or need
  quotas, subscription billing or payments.
- Set embed allow-list policy and decide which templates may be publicly
  discoverable.

## 5. Proposed implementation sequence

Each phase depends on decisions and acceptance criteria from the earlier
phases. This is a proposed sequence, not a work-start authorization.

### Phase 0 — Scope and acceptance criteria

1. Define the first public release and explicitly defer lower-priority
   capabilities.
2. Resolve the open decisions above or record approved defaults.
3. Write acceptance criteria for account onboarding, tenant isolation,
   document analysis, human review and estimation.

**Exit:** agreed release scope, data/privacy rules and measurable acceptance
criteria.

### Phase 1 — Vercel and service-provider feasibility

1. Build a small deployment proof of concept for routing the current Express
   API and serving the studio UI on Vercel.
2. Verify cold starts, environment variables, MongoDB connection reuse,
   request/body limits and logging.
3. Confirm Firebase Authentication, MongoDB Atlas, file storage, email
   delivery and rate-limit services can be used from the target environment
   within free-tier capacity and the approved cost limits.

**Exit:** a documented deployment shape and approved provider choices; identify
any required hosting or architecture change before building dependent features.

### Phase 2 — Multi-user identity and durable data foundation

1. Add invite-based sign-in using the selected identity provider.
2. Map external identity subjects to application users and the approved
   individual-workspace/role model.
3. Migrate the fixed administrator identity without exposing existing private
   data.
4. Add organization/user ownership to persisted entities and scope every
   private read, update and delete to that identity.
5. Configure durable database connections and define backups, retention and
   deletion behavior.

**Exit:** invited users can sign in, and cross-user access is prevented by the
service and persistence layers.

### Phase 3 — Existing design studio in a multi-user deployment

1. Connect the existing generation, template, starter, publication and usage
   workflows to the new identity model.
2. Enforce per-user or per-organization usage limits if approved.
3. Configure embed origin restrictions, session invalidation behavior and
   shared rate limits appropriate for the deployed topology.
4. Resolve the prototype-form and credits/billing decisions.

**Exit:** existing design-studio workflows work for multiple invited users with
isolated private data and an approved public-sharing policy.

### Phase 4 — Requirements analysis

1. Implement validated text submission and safe file ingestion using approved
   formats and storage.
2. Extract structured requirements and retain traceable references to source
   text/pages.
3. Classify requirements and flag uncertainty, ambiguity, duplicates and
   conflicts.
4. Add project storage and a human review/edit/approval workflow.

**Exit:** an invited user can submit agreed input types, inspect traceable
analysis results, and approve or correct them.

### Phase 5 — Estimation foundation and data collection

1. Implement the approved human-estimation workflow and, if accepted, an
   explicitly non-trained baseline.
2. Add consented collection/import of historical issues, estimates and
   outcomes, with organization-level data isolation.
3. Profile and validate the available dataset before selecting a model.
4. Train/evaluate only if the agreed quality threshold is met; expose
   confidence and rationale and retain human override.

**Exit:** either a validated estimator meeting the agreed bar, or a documented
decision to keep estimation human-led while more data is collected.

### Phase 6 — Release readiness

1. Deploy the approved build to Vercel with production secrets, database,
   identity, storage, email and abuse controls.
2. Configure monitoring, error alerts, backups, recovery steps and cost
   controls.
3. Run the broader end-to-end, multi-tenant, upload, persistence, browser and
   deployment verification after the agreed features are implemented.
4. Update setup, privacy, user and operations documentation to match actual
   behavior.

**Exit:** release acceptance criteria pass and operational ownership is
assigned.

## 6. Required inputs and services checklist

- [ ] Vercel project/account, domain and production environment ownership.
- [ ] Firebase project, authorized domains and server credentials.
- [ ] Approve a custom-domain purchase budget before registration; map an app subdomain to Vercel and configure Mailjet sender/DNS authentication.
- [ ] Verify Mailjet account setup from Pakistan and authenticate the selected sender domain.
- [ ] MongoDB Atlas project/region, backup and retention choices.
- [ ] Secure object-storage free tier and upload quota; define behavior when its quota is reached.
- [ ] Select the smallest capable Gemini model/free quota; review terms, region, retention and implement the approved notice/consent flow.
- [ ] Formats selected: PDF, DOCX, TXT and Markdown, searchable PDFs only,
  English and Urdu, with provisional upload limits of 10 MB/file,
  3 files/analysis and 25 pages/PDF.
- [x] Requirements taxonomy: functional, non-functional and constraint; review/approval workflow confirmed.
- [x] Ambiguity/duplicate/conflict handling: flag for review; do not auto-resolve.
- [x] CSV export selected for reviewed requirements; defer direct Jira/GitHub integrations.
- [x] Fibonacci story-point scale selected for initial estimates.
- [x] Initial estimation method: transparent rubric-based baseline with user review.
- [x] Estimate each reviewed requirement; feature/project roll-ups are deferred.
- [x] Rubric factors: scope/complexity, uncertainty/novelty, dependencies/integration and testing/validation; exclude business priority.
- [x] Self-service user data export and account deletion selected.
- [ ] Calibrate the rubric; define historical-data source/permissions and model evaluation bar.
- [ ] Embed origins, rate limits, session revocation and monitoring policy.
- [ ] Decision on functional form submissions and paid plans/quotas.

## 7. Verification approach

The project owner asked to complete the application before moving ahead with
more testing. Keep the existing suite as a regression baseline while features
are developed; defer the expanded test campaign and final report until the
approved scope is implemented. At completion, verify the release criteria
against the real selected services and public deployment, not just mocks or
local in-memory storage.

No implementation or new feature work is implied by this planning document.
