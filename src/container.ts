/**
 * ============================================================================
 * ROLE    : COMPOSITION ROOT (manual Dependency Injection)
 *
 * The ONLY file that names concrete classes (GeminiProvider, PostgresDatabaseService...).
 * Everything else depends on interfaces/abstractions. This is what makes the
 * Strategy, Adapter and Repository patterns actually swappable:
 *
 *   - Change AI vendor  -> edit the `provider` / `embedder` lines below.
 *   - Change database   -> edit the `db` line below.
 *   - Unit tests        -> build the services with fakes instead of this file.
 * ============================================================================
 */
import { AppConfig, loadConfig } from "./config";
import { GeminiProvider } from "./ai/GeminiProvider";
import { MockProvider } from "./ai/MockProvider";
import { GeminiEmbeddingProvider } from "./ai/GeminiEmbeddingProvider";
import { LocalEmbeddingProvider } from "./ai/LocalEmbeddingProvider";
import { AIProvider } from "./ai/AIProvider";
import { EmbeddingProvider } from "./ai/EmbeddingProvider";
import { ComponentTypeRouter } from "./ai/ComponentTypeRouter";
import { ResponseParser } from "./ai/ResponseParser";
import { InMemoryDatabaseService } from "./persistence/InMemoryDatabaseService";
import { PostgresDatabaseService } from "./persistence/PostgresDatabaseService";
import { DatabaseService } from "./persistence/DatabaseService";
import { SchemaValidator } from "./validation/SchemaValidator";
import { RendererRegistry } from "./rendering/RendererRegistry";
import { AuthService } from "./services/AuthService";
import { PreviewService } from "./services/PreviewService";
import { EmbedService } from "./services/EmbedService";
import { GenerationService } from "./services/GenerationService";
import { TemplateService } from "./services/TemplateService";
import { AdminAuthService } from "./services/AdminAuthService";
import { SessionService } from "./services/SessionService";
import { DesignStarterService } from "./services/DesignStarterService";
import { InvitationService } from "./services/InvitationService";
import { UserAdminService } from "./services/UserAdminService";
import { RequirementsService } from "./services/RequirementsService";
import { DocumentExtractionService } from "./services/DocumentExtractionService";
import { FirebaseAuthService } from "./services/FirebaseAuthService";
import { ConsoleEmailService, EmailService, MailjetEmailService } from "./services/EmailService";
import { DesignKnowledgeService } from "./services/DesignKnowledgeService";
import { UsageService } from "./services/UsageService";
import { HistoryService } from "./services/HistoryService";
import { PlacementService } from "./services/PlacementService";
import { SiteService } from "./services/SiteService";
import { DnsTxtResolver, SafeHttpFetcher } from "./services/SafeHttpFetcher";
import { UserRole } from "./domain/enums";

/** Fixed id of the built-in administrator row (a UUID, so every database accepts it). */
export const ADMIN_USER_ID = "00000000-0000-4000-8000-000000000001";

/** Build the whole object graph once. Variables are typed by INTERFACE on purpose. */
export async function buildContainer(env: NodeJS.ProcessEnv = process.env) {
  const config: AppConfig = loadConfig(env);
  const adminAuth = new AdminAuthService(config.admin.email, config.admin.password);

  // --- infrastructure: the swappable seams ---
  const db: DatabaseService = config.databaseUrl
    ? new PostgresDatabaseService(config.databaseUrl, { maxConnections: config.databaseMaxConnections, ssl: config.databaseSsl })
    : new InMemoryDatabaseService();
  await db.connect();
  if (!config.databaseUrl && config.isProduction) {
    console.warn("[webcraft] WARNING: DATABASE_URL is not set - data lives in memory and is lost on restart.");
  }
  await db.saveUser({
    id: ADMIN_USER_ID, name: "WebCraft Admin", email: adminAuth.email,
    role: UserRole.PLATFORM_ADMIN, dataRetention: "USER_CONTROLLED", createdAt: new Date(),
  });

  const provider: AIProvider = config.geminiApiKey ? new GeminiProvider(config.geminiApiKey, config.geminiModel) : new MockProvider();
  const embedder: EmbeddingProvider = config.geminiApiKey
    ? new GeminiEmbeddingProvider(config.geminiApiKey, config.embeddingModel)
    : new LocalEmbeddingProvider();
  const emails: EmailService = config.mailjet ? new MailjetEmailService(config.mailjet) : new ConsoleEmailService();
  console.log(`[webcraft] database=${config.databaseUrl ? "PostgreSQL" : "in-memory"}  ai=${config.geminiApiKey ? "Gemini" : "mock"}  embeddings=${embedder.name}  email=${emails.delivers ? "Mailjet" : "console"}`);

  // --- shared helpers ---
  const validator = new SchemaValidator();
  const renderers = new RendererRegistry();
  const preview = new PreviewService(renderers);
  const sessions = new SessionService(db);
  const auth = new AuthService(db, (token) => sessions.verify(token));
  const firebaseAuth = new FirebaseAuthService(db, config.firebase.projectId, config.firebase.serviceAccountJson, config.firebase.serviceAccountFile, undefined, config.allowSignup);

  // RAG store: seed the curated library in the background so start-up stays fast.
  const knowledge = new DesignKnowledgeService(db, embedder);
  void knowledge.ensureSeeded().catch((error) => console.warn("[webcraft] design library not embedded yet:", (error as Error).message));

  // --- Facades exposed to the API layer ---
  return {
    config,
    generation: new GenerationService(provider, new ComponentTypeRouter(), new ResponseParser(), validator, 2, knowledge, config.refinePass),
    templates: new TemplateService(db, validator, auth, preview, knowledge),
    designStarters: new DesignStarterService(preview),
    embed: new EmbedService(db, preview),
    sites: new SiteService(db, new PlacementService(config.geminiApiKey ? provider : undefined), preview, new SafeHttpFetcher(), new DnsTxtResolver(), config.allowLocalSites),
    usage: new UsageService(db, config.userCreditLimit),
    history: new HistoryService(db),
    invitations: new InvitationService(db, emails, firebaseAuth),
    userAdmin: new UserAdminService(db),
    requirements: new RequirementsService(db, auth),
    documents: new DocumentExtractionService(config.maxUploadBytes),
    preview,
    auth,
    adminAuth,
    sessions,
    firebaseAuth,
    knowledge,
    emails,
    db,
  };
}

export type Container = Awaited<ReturnType<typeof buildContainer>>;

/** Lazy singleton so serverless routes reuse one connection. A failed build is NOT cached, so the next request retries. */
let cached: Promise<Container> | undefined;
export const getContainer = (): Promise<Container> => {
  cached ??= buildContainer().catch((error) => { cached = undefined; throw error; });
  return cached;
};
