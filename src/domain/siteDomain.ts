/**
 * ============================================================================
 * LAYER   : Domain
 * PURPOSE : What counts as a "local development" site, i.e. a website running on
 *           the developer's own computer (localhost, 127.x.x.x, [::1], *.localhost),
 *           optionally with a port. Shared by the services and the repositories
 *           (the Postgres unique index in migration 3 mirrors this pattern).
 * ============================================================================
 */
export const LOCAL_SITE_PATTERN = /^(localhost|127(?:\.\d{1,3}){3}|\[::1\]|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.localhost)(?::\d{1,5})?$/;

export const isLocalSiteDomain = (domain: string): boolean => LOCAL_SITE_PATTERN.test(domain.toLowerCase());
