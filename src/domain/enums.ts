/**
 * ============================================================================
 * LAYER   : Domain Model (see "Domain Model" group in the class diagram)
 * PURPOSE : Closed sets of allowed values, modelled as enumerations so invalid
 *           states (e.g. component type "BUTTON") are rejected at compile time.
 * ============================================================================
 */

/** The kinds of UI component Web-Craft can generate. Drives schema + renderer choice. */
export enum ComponentType {
  PAGE = "PAGE",
  COMPONENT = "COMPONENT",
  FORM = "FORM",
  NAVBAR = "NAVBAR",
  THEME = "THEME",
  ANIMATION = "ANIMATION",
}

/** Who may see a template. PUBLIC templates can be served by EmbedService. */
export enum Visibility {
  PRIVATE = "PRIVATE",
  PUBLIC = "PUBLIC",
}

/** Lifecycle state of a template. Only PUBLISHED + PUBLIC templates are embeddable. */
export enum TemplateStatus {
  DRAFT = "DRAFT",
  PUBLISHED = "PUBLISHED",
}

/** First-release application roles. */
export enum UserRole {
  PLATFORM_ADMIN = "PLATFORM_ADMIN",
  STANDARD_USER = "STANDARD_USER",
}

/** Lifecycle state for administrator-issued, single-use invitations. */
export enum InvitationStatus {
  PENDING = "PENDING",
  ACCEPTED = "ACCEPTED",
  EXPIRED = "EXPIRED",
  REVOKED = "REVOKED",
}

/** Requirement classification approved for the MVP. */
export enum RequirementType {
  FUNCTIONAL = "FUNCTIONAL",
  NON_FUNCTIONAL = "NON_FUNCTIONAL",
  CONSTRAINT = "CONSTRAINT",
}

export enum RequirementStatus {
  DRAFT = "DRAFT",
  APPROVED = "APPROVED",
  REJECTED = "REJECTED",
}
