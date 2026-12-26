/**
 * ============================================================================
 * ROLE    : Configuration (single place that reads environment variables)
 *
 * Placeholder values such as "{{FIREBASE_PROJECT_ID}}" (left over from a copied
 * example file) are treated as NOT SET, so a half-filled .env never produces a
 * half-configured service.
 * ============================================================================
 */
export interface AppConfig {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  host: string;
  /** Public base URL of this deployment (used in invitation links and snippets). */
  appBaseUrl?: string;
  databaseUrl?: string;
  databaseSsl: boolean;
  databaseMaxConnections: number;
  geminiApiKey?: string;
  geminiModel: string;
  embeddingModel: string;
  /** Run a second AI pass that critiques and improves each generated design. */
  refinePass: boolean;
  admin: { email: string; password: string; sessionSecret: string };
  firebase: { projectId?: string; serviceAccountJson?: string; serviceAccountFile?: string };
  mailjet?: { apiKey: string; apiSecret: string; senderEmail: string; senderName: string };
  /** Express "trust proxy" value, so rate limits see the real client IP. */
  trustProxy: boolean | number;
  cookieSecure: boolean;
  /** true = any verified Google account may create an account; false = invitation only. */
  allowSignup: boolean;
  /** Let users link and deploy to sites running on their own computer (localhost). */
  allowLocalSites: boolean;
  generateLimitPerMin: number;
  /** Lifetime generation credits per standard user; 0 = unlimited. */
  userCreditLimit: number;
  maxUploadBytes: number;
}

const clean = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  if (!trimmed || /^\{\{.*\}\}$/.test(trimmed)) return undefined;
  return trimmed;
};

const num = (value: string | undefined, fallback: number): number => {
  const parsed = Number(clean(value));
  return Number.isFinite(parsed) ? parsed : fallback;
};

const flag = (value: string | undefined, fallback: boolean): boolean => {
  const v = clean(value)?.toLowerCase();
  if (v === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(v);
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = clean(env.NODE_ENV) ?? "development";
  const isProduction = nodeEnv === "production";
  const onVercel = Boolean(env.VERCEL);

  const mailKey = clean(env.MAILJET_API_KEY);
  const mailSecret = clean(env.MAILJET_API_SECRET);
  const mailSender = clean(env.MAILJET_SENDER_EMAIL);

  const trustRaw = clean(env.TRUST_PROXY);
  const trustProxy: boolean | number =
    trustRaw === undefined ? (onVercel ? 1 : false)
      : /^\d+$/.test(trustRaw) ? Number(trustRaw)
        : ["true", "yes", "on"].includes(trustRaw.toLowerCase());

  return {
    nodeEnv,
    isProduction,
    port: num(env.PORT, 3000),
    host: clean(env.HOST) ?? "127.0.0.1",
    appBaseUrl: clean(env.APP_BASE_URL)?.replace(/\/+$/, ""),
    databaseUrl: clean(env.DATABASE_URL),
    databaseSsl: flag(env.DATABASE_SSL, false),
    databaseMaxConnections: num(env.DATABASE_MAX_CONNECTIONS, onVercel ? 2 : 8),
    geminiApiKey: clean(env.GEMINI_API_KEY),
    geminiModel: clean(env.GEMINI_MODEL) ?? "gemini-3.5-flash-lite",
    embeddingModel: clean(env.GEMINI_EMBEDDING_MODEL) ?? "gemini-embedding-001",
    refinePass: flag(env.GENERATION_REFINE, false),
    admin: {
      email: clean(env.ADMIN_EMAIL) ?? "",
      password: clean(env.ADMIN_PASSWORD) ?? "",
      sessionSecret: clean(env.ADMIN_SESSION_SECRET) ?? "",
    },
    firebase: {
      projectId: clean(env.FIREBASE_PROJECT_ID),
      serviceAccountJson: clean(env.FIREBASE_SERVICE_ACCOUNT_JSON),
      serviceAccountFile: clean(env.FIREBASE_SERVICE_ACCOUNT_FILE),
    },
    mailjet: mailKey && mailSecret && mailSender
      ? { apiKey: mailKey, apiSecret: mailSecret, senderEmail: mailSender, senderName: clean(env.MAILJET_SENDER_NAME) ?? "WebCraft AI" }
      : undefined,
    trustProxy,
    // Secure cookies need HTTPS; localhost over plain HTTP is allowed via COOKIE_SECURE=false.
    cookieSecure: flag(env.COOKIE_SECURE, isProduction),
    allowSignup: flag(env.ALLOW_SIGNUP, true),
    allowLocalSites: flag(env.ALLOW_LOCAL_SITES, true),
    generateLimitPerMin: num(env.GENERATE_LIMIT_PER_MIN, 10),
    userCreditLimit: num(env.USER_CREDIT_LIMIT, 0),
    maxUploadBytes: num(env.MAX_UPLOAD_BYTES, 10 * 1024 * 1024),
  };
}
