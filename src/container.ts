/**
 * ============================================================================
 * ROLE    : COMPOSITION ROOT (manual Dependency Injection)
 *
 * The ONLY file that names concrete classes (GeminiProvider, MongoDatabaseService).
 * Everything else depends on interfaces/abstractions. This is what makes the
 * Strategy, Adapter and Repository patterns actually swappable:
 *
 *   - Change AI vendor  -> edit the single `provider` line below.
 *   - Change database   -> edit the single `db` line below.
 *   - Unit tests        -> build the services with fakes instead of this file.
 * ============================================================================
 */
import { GeminiProvider } from "./ai/GeminiProvider";
import { MockProvider } from "./ai/MockProvider";
import { InMemoryDatabaseService } from "./persistence/InMemoryDatabaseService";
import { AIProvider } from "./ai/AIProvider";
import { ComponentTypeRouter } from "./ai/ComponentTypeRouter";
import { ResponseParser } from "./ai/ResponseParser";
import { SchemaValidator } from "./validation/SchemaValidator";
import { RendererRegistry } from "./rendering/RendererRegistry";
import { MongoDatabaseService } from "./persistence/MongoDatabaseService";
import { DatabaseService } from "./persistence/DatabaseService";
import { AuthService } from "./services/AuthService";
import { PreviewService } from "./services/PreviewService";
import { EmbedService } from "./services/EmbedService";
import { GenerationService } from "./services/GenerationService";
import { TemplateService } from "./services/TemplateService";
import { AdminAuthService } from "./services/AdminAuthService";
import { DesignStarterService } from "./services/DesignStarterService";
import { InvitationService } from "./services/InvitationService";
import { RequirementsService } from "./services/RequirementsService";
import { UserRole } from "./domain/enums";
import { DocumentExtractionService } from "./services/DocumentExtractionService";
import { FirebaseAuthService } from "./services/FirebaseAuthService";

const ADMIN_USER_ID = "000000000000000000000001";

/** Build the whole object graph once. Variables are typed by INTERFACE on purpose. */
export async function buildContainer(env = process.env) {
  const adminAuth = new AdminAuthService(
    env.ADMIN_EMAIL ?? "",
    env.ADMIN_PASSWORD ?? "",
    env.ADMIN_SESSION_SECRET ?? ""
  );
  // --- infrastructure: the two swappable seams ---
  // Repository: real MongoDB if MONGODB_URI is set, otherwise in-memory (dev mode).
  const db: DatabaseService = env.MONGODB_URI
    ? new MongoDatabaseService(env.MONGODB_URI, env.MONGODB_DATABASE_NAME || "webcraft")
    : new InMemoryDatabaseService();
  await db.connect();
  await db.saveUser({
    id: ADMIN_USER_ID,
    name: "WebCraft Admin",
    email: adminAuth.email,
    role: UserRole.PLATFORM_ADMIN,
    dataRetention: "USER_CONTROLLED",
    createdAt: new Date(),
  });
  // Strategy: real Gemini if GEMINI_API_KEY is set, otherwise the offline mock.
  const provider: AIProvider = env.GEMINI_API_KEY
    ? new GeminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL)
    : new MockProvider();
  console.log(`[webcraft] database=${env.MONGODB_URI ? "MongoDB" : "in-memory"}  ai=${env.GEMINI_API_KEY ? "Gemini" : "mock"}`);

  // --- shared helpers ---
  const validator = new SchemaValidator();
  const renderers = new RendererRegistry();
  const preview = new PreviewService(renderers);
  const auth = new AuthService(db, async (token) =>
    adminAuth.isValidSession(token) ? { userId: ADMIN_USER_ID, role: UserRole.PLATFORM_ADMIN } : null
  );
  const invitations = new InvitationService(db, auth);
  const requirements = new RequirementsService(db, auth);
  const documents = new DocumentExtractionService();
  const firebaseAuth = new FirebaseAuthService(
    db,
    env.FIREBASE_PROJECT_ID,
    env.FIREBASE_SERVICE_ACCOUNT_JSON,
    env.FIREBASE_SERVICE_ACCOUNT_FILE
  );

  // --- Facades exposed to the API layer ---
  return {
    generation: new GenerationService(provider, new ComponentTypeRouter(), new ResponseParser(), validator),
    templates: new TemplateService(db, validator, auth, preview),
    designStarters: new DesignStarterService(preview),
    embed: new EmbedService(db, preview),
    preview,
    auth,
    adminAuth,
    invitations,
    requirements,
    documents,
    firebaseAuth,
    db,
  };
}

/** Lazy singleton so serverless/Next.js routes reuse one connection. */
let cached: ReturnType<typeof buildContainer> | undefined;
export const getContainer = () => (cached ??= buildContainer());
