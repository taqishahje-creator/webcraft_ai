/**
 * ============================================================================
 * LAYER   : Domain Model (Template, TemplateVersion, User, ComponentSpec,
 *           ThemeConfig - exactly the classes shown in the class diagram)
 * PURPOSE : Plain data shapes shared by every layer.
 *
 * REPOSITORY RULE (guide 3.5): the Repository returns THESE objects, never raw
 * database rows. That is why `id` is a plain string here and not a driver-
 * specific type: the domain does not know which database exists.
 * ============================================================================
 */
import { ComponentType, InvitationStatus, RequirementStatus, RequirementType, TemplateStatus, UserRole, Visibility } from "./enums";

/** Visual design tokens applied to every generated component (diagram: ThemeConfig). */
export interface ThemeConfig {
  primaryColor: string;
  backgroundColor: string;
  borderRadius: string;
  fontFamily: string;
}

/**
 * The structured output of the AI pipeline (diagram: ComponentSpec).
 * A renderer turns this into HTML/CSS; the database stores it inside a Template.
 */
export interface ComponentSpec {
  type: ComponentType;
  /** Type-specific data, e.g. form fields or navbar links. Shape depends on `type`. */
  properties: Record<string, unknown>;
  theme: ThemeConfig;
}

/** An application user (diagram: User). */
export interface User {
  id: string;
  name: string;
  email: string;
  role?: UserRole;
  externalIdentityId?: string;
  dataRetention?: "USER_CONTROLLED";
  /** Set when an administrator suspended the account. Suspended users cannot sign in. */
  disabledAt?: Date;
  createdAt: Date;
}

/** One row of the administrator's user list. */
export interface UserSummary {
  user: User;
  designs: number;
  published: number;
  sites: number;
  generations: number;
  creditsUsed: number;
  /** Most recent login session still on record (expired sessions are purged). */
  lastSignInAt?: Date;
}

/** A saved, shareable component design (diagram: Template). */
export interface Template {
  id: string;
  ownerId: string;
  title: string;
  componentType: ComponentType;
  visibility: Visibility;
  status: TemplateStatus;
  specification: ComponentSpec;
  createdAt: Date;
}

/** Immutable history snapshot of a template's specification (diagram: TemplateVersion). */
export interface TemplateVersion {
  id: string;
  templateId: string;
  version: number;
  specification: ComponentSpec;
  createdAt: Date;
}

/** Aggregated model usage for a user. Credits represent successful generations. */
export interface UsageSummary {
  inputTokens: number;
  outputTokens: number;
  generations: number;
  creditsUsed: number;
}

/** Identity of the logged-in caller, produced by AuthService. */
export interface Session {
  userId: string;
  role?: UserRole;
  /** Id of the server-side session row (present for cookie sessions). */
  sessionId?: string;
}

/** A server-side login session. Only a SHA-256 hash of the cookie token is stored. */
export interface AuthSession {
  id: string;
  userId: string;
  tokenHash: string;
  kind: "ADMIN" | "GOOGLE";
  createdAt: Date;
  expiresAt: Date;
  lastSeenAt: Date;
  userAgent?: string;
}

/** One AI generation, kept so users can review and reopen their history. */
export interface GenerationRecord {
  id: string;
  userId: string;
  prompt: string;
  style?: string;
  componentType: ComponentType;
  specification: ComponentSpec;
  inputTokens: number;
  outputTokens: number;
  creditsUsed: number;
  /** Set when the user saved this generation as a template. */
  templateId?: string;
  createdAt: Date;
}

/** A website the user owns and has linked (or is verifying) to deploy designs onto. */
export interface Site {
  id: string;
  ownerId: string;
  /** Lower-case hostname without scheme, e.g. "example.com". */
  domain: string;
  /** Public identifier used by the loader snippet. Not a secret. */
  siteKey: string;
  /** Secret proof-of-ownership value the owner must publish on the site. */
  verificationToken: string;
  verifiedAt?: Date;
  verifiedVia?: "DNS" | "META" | "LOCAL";
  createdAt: Date;
}

export type PlacementPosition = "before" | "after" | "prepend" | "append";

/** Where on the user's page a deployed design is inserted. */
export interface Placement {
  /** The user's own words, kept for reference. */
  description: string;
  /** CSS selectors tried in order; the first match wins. */
  selectors: string[];
  position: PlacementPosition;
  /** Which paths get the design: "/" exact, "/blog/*" prefix, or "*" everywhere. */
  pathPattern: string;
}

/** A saved design placed on a verified site. */
export interface Deployment {
  id: string;
  siteId: string;
  templateId: string;
  name: string;
  placement: Placement;
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/** Vector-searchable knowledge: curated design examples and users' own designs. */
export type EmbeddingKind = "EXAMPLE" | "TEMPLATE";

export interface EmbeddingRecord {
  kind: EmbeddingKind;
  refId: string;
  /** Owning user for TEMPLATE rows; null for shared curated examples. */
  ownerId: string | null;
  /** The text that was embedded. */
  content: string;
  /** Hash of `content` + model; lets seeding skip rows that have not changed. */
  contentHash: string;
  /** Embedding model name. Vectors from different models are never compared. */
  model: string;
  payload: Record<string, unknown>;
  vector: number[];
}

export interface EmbeddingMatch {
  kind: EmbeddingKind;
  refId: string;
  ownerId: string | null;
  content: string;
  payload: Record<string, unknown>;
  /** Cosine similarity, higher is closer (max 1). */
  score: number;
}

export interface Invitation {
  id: string;
  email: string;
  tokenHash: string;
  status: InvitationStatus;
  expiresAt: Date;
  createdBy: string;
  acceptedUserId?: string;
  createdAt: Date;
}

export interface RequirementSource {
  fileName?: string;
  filePage?: number;
  excerpt: string;
}

export interface RequirementItem {
  id: string;
  projectId: string;
  title: string;
  description: string;
  type: RequirementType;
  status: RequirementStatus;
  confidence: number;
  uncertainty: string[];
  sources: RequirementSource[];
  storyPoints?: number;
  storyPointReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface RequirementsProject {
  id: string;
  ownerId: string;
  title: string;
  inputText: string;
  consentRecorded: boolean;
  createdAt: Date;
  updatedAt: Date;
}
