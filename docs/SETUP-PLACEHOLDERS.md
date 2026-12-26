> **Note:** the database section of this file (MongoDB Atlas) is superseded. The app now uses PostgreSQL with pgvector (`DATABASE_URL`); see SETUP.md. Firebase and Mailjet sections still apply.

# WebCraft AI — Real Data and Service Placeholders

Replace every `{{...}}` value below before production. Do not commit real secrets.
The application should start locally with mock AI and in-memory storage until these
fields are supplied.

## 1. Required identity and database values

| Placeholder | Where it goes | Purpose |
|---|---|---|
| `{{ADMIN_EMAIL}}` | `.env` / Vercel environment | Initial platform administrator email |
| `{{ADMIN_PASSWORD}}` | `.env` / Vercel environment | Initial platform administrator password |
| `{{ADMIN_SESSION_SECRET}}` | `.env` / Vercel environment | Signs the existing admin session cookie; use at least 32 random bytes |
| `{{FIREBASE_PROJECT_ID}}` | Firebase setup and app environment | Project identity for invite-based Firebase Authentication |
| `{{FIREBASE_WEB_API_KEY}}` | Public app environment | Firebase web client configuration |
| `{{FIREBASE_AUTH_DOMAIN}}` | Firebase authorized domain | Browser sign-in domain |
| `{{FIREBASE_SERVICE_ACCOUNT_JSON}}` | Server-only Vercel secret | Server-side Firebase verification; do not expose in `public/` |
| `{{FIREBASE_SERVICE_ACCOUNT_FILE}}` | Local `.env` only | Absolute Windows path to the downloaded Firebase JSON file; preferred for local development |
| `{{MONGODB_ATLAS_URI}}` | `MONGODB_URI` | Free-tier/production Atlas connection string |
| `{{MONGODB_DATABASE_NAME}}` | Mongo constructor or environment | Database name; default is `webcraft` |

### MongoDB Atlas setup sequence

1. Open [MongoDB Atlas](https://cloud.mongodb.com/) and sign in.
2. Create an organization and project if they do not already exist.
3. Create an M0 free cluster where available.
4. Open **Database Access** and create a database user with a strong generated password.
5. Open **Network Access** and add `0.0.0.0/0` only while you need Vercel's dynamic
   serverless IPs to connect. Review tighter IP controls later if Atlas offers a
   free/static-IP integration.
6. Open **Database → Connect → Drivers**, choose Node.js, and copy the URI.
7. Replace `<password>` in the URI and place it in `.env`:

   ```text
   MONGODB_URI=mongodb+srv://<username>:<url-encoded-password>@<cluster-host>/webcraft?retryWrites=true&w=majority
   MONGODB_DATABASE_NAME=webcraft
   ```

8. Run `npm run db:check`.
9. Confirm the output reports `MongoDB connected: database=webcraft`.
10. Start the app with `npm run dev`; `/api/health` should report
    `"database":"mongodb"` and templates/data will persist across restarts.

For Vercel, add `MONGODB_URI` and `MONGODB_DATABASE_NAME` under **Project →
Settings → Environment Variables** for Production and Preview. Mark the URI as
sensitive/secret.

## 2. AI and consent values

| Placeholder | Where it goes | Purpose |
|---|---|---|
| `{{GEMINI_API_KEY}}` | `GEMINI_API_KEY` | Server-only Gemini key |
| `{{GEMINI_MODEL}}` | `GEMINI_MODEL` | Smallest Gemini model that passes English/Urdu quality and cost checks |
| `{{GEMINI_PROCESSING_REGION}}` | Privacy notice and provider configuration | Disclose the processing region before user consent |
| `{{GEMINI_RETENTION_POLICY}}` | Privacy notice | Record provider retention/data-training terms |
| `{{GEMINI_FREE_QUOTA_LIMIT}}` | API guardrails | Maximum requests/tokens to stay within the selected free tier |
| `{{PRIVACY_NOTICE_URL}}` | Requirements consent UI | Real notice explaining third-party processing |
| `{{TERMS_URL}}` | Requirements consent UI | Terms governing AI processing |

Before enabling Gemini for requirements:
1. Verify current provider terms, retention and model availability.
2. Add a short consent prompt that links to the real notice.
3. Set an application-wide and per-user usage cap.
4. Use the mock/rule-based analyzer until provider approval is complete.

## 3. Invitation email and domain values

| Placeholder | Where it goes | Purpose |
|---|---|---|
| `{{CUSTOM_DOMAIN}}` | DNS and Vercel | Owned domain, not the existing `vercel.app` subdomain |
| `{{APP_BASE_URL}}` | `APP_BASE_URL` | Public HTTPS URL used for invitation links |
| `{{MAILJET_API_KEY}}` | Server-only environment | Invitation email API key |
| `{{MAILJET_API_SECRET}}` | Server-only environment | Invitation email API secret |
| `{{MAILJET_SENDER_EMAIL}}` | Mailjet sender verification | Authenticated address, for example `noreply@{{CUSTOM_DOMAIN}}` |
| `{{MAILJET_SENDER_NAME}}` | Mailjet sender settings | Public sender name |
| `{{DNS_DKIM_RECORDS}}` | Domain DNS | Mailjet authentication records |
| `{{DNS_SPF_RECORD}}` | Domain DNS | Mailjet/SPF authentication record |

Mailjet account approval from Pakistan and DNS authentication must be verified.
Do not assume the existing Vercel subdomain can be authenticated as a sender domain.

## 4. File storage and upload values

| Placeholder | Where it goes | Purpose |
|---|---|---|
| `{{OBJECT_STORAGE_PROVIDER}}` | Deployment configuration | Preferred free-tier object store |
| `{{OBJECT_STORAGE_BUCKET}}` | Server environment | Bucket/container for retained source files |
| `{{OBJECT_STORAGE_REGION}}` | Privacy/deployment configuration | Data storage region |
| `{{OBJECT_STORAGE_ACCESS_KEY}}` | Server-only environment | Storage credential |
| `{{OBJECT_STORAGE_SECRET}}` | Server-only environment | Storage secret |
| `{{OBJECT_STORAGE_PUBLIC_URL}}` | Signed download generation | Base URL or leave empty for signed URLs |

The configured MVP limits are 10 MB/file, 3 files/analysis and 25 PDF pages.
OCR, scanned-PDF support and direct public file URLs are intentionally deferred.

## 5. First-release operational values

| Placeholder | Where it goes | Purpose |
|---|---|---|
| `{{ALLOWED_EMBED_ORIGINS}}` | `EmbedService` and environment | Exact external origins allowed to embed published content |
| `{{RATE_LIMIT_STORE_URL}}` | Shared rate-limit configuration | Optional Redis/shared store; not required for local MVP |
| `{{MONITORING_WEBHOOK_URL}}` | Server/deployment alerting | Free or low-cost error alert destination |
| `{{BACKUP_RETENTION_DAYS}}` | MongoDB Atlas backup policy | Backup retention period |
| `{{ACCOUNT_SUPPORT_EMAIL}}` | UI and deletion/help workflows | Human support address |
| `{{PRIVACY_CONTACT_EMAIL}}` | Privacy notice/account flow | Data request contact |

## 6. Values that should remain on hold

- Custom domain purchase and renewal budget
- Trained Agile estimator
- Jira/GitHub integrations
- Roman Urdu/code-mixed support
- OCR for scanned PDFs
- Paid Gemini, storage, email or database upgrades
- Direct billing/subscription plan

## 7. Fill status

- [ ] Initial admin account
- [ ] Firebase project and server verification
- [ ] MongoDB Atlas URI
- [ ] Gemini key, model and approved terms
- [ ] Custom domain budget and DNS domain
- [ ] Mailjet account, sender and DNS authentication
- [ ] Object-storage bucket and credentials
- [ ] Privacy/terms URLs
- [ ] Embed origin allow-list
- [ ] Monitoring and backup policy
