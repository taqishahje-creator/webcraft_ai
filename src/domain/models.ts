/**
 * ============================================================================
 * LAYER   : Domain Model (Template, TemplateVersion, User, ComponentSpec,
 *           ThemeConfig - exactly the classes shown in the class diagram)
 * PURPOSE : Plain data shapes shared by every layer.
 *
 * REPOSITORY RULE (guide 3.5): the Repository returns THESE objects, never raw
 * MongoDB documents. That is why `id` is a plain string here and not an
 * ObjectId: the domain does not know MongoDB exists.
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
  createdAt: Date;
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
