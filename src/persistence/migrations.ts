/**
 * ============================================================================
 * LAYER   : Persistence (schema)
 * PURPOSE : Ordered, append-only SQL migrations applied by PostgresDatabaseService
 *           at start-up. NEVER edit a released migration; add a new one instead.
 *
 * Requires the `pgvector` extension (the docker-compose image ships it; Neon,
 * Supabase and most managed Postgres offer it).
 * Embeddings use 768 dimensions. If you change EMBEDDING_DIMENSIONS, add a NEW
 * migration that rebuilds the column and re-embed the data.
 * ============================================================================
 */
export const EMBEDDING_DIMENSIONS = 768;

export interface Migration {
  id: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    id: 1,
    name: "core schema",
    sql: `
      CREATE EXTENSION IF NOT EXISTS vector;

      CREATE TABLE users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name text NOT NULL,
        email text NOT NULL,
        role text NOT NULL DEFAULT 'STANDARD_USER',
        external_identity_id text,
        data_retention text NOT NULL DEFAULT 'USER_CONTROLLED',
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX users_email_key ON users (lower(email));
      CREATE UNIQUE INDEX users_external_identity_key ON users (external_identity_id) WHERE external_identity_id IS NOT NULL;

      CREATE TABLE auth_sessions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash text NOT NULL UNIQUE,
        kind text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        expires_at timestamptz NOT NULL,
        last_seen_at timestamptz NOT NULL DEFAULT now(),
        user_agent text
      );
      CREATE INDEX auth_sessions_user_idx ON auth_sessions (user_id);
      CREATE INDEX auth_sessions_expiry_idx ON auth_sessions (expires_at);

      CREATE TABLE rate_limits (
        key text PRIMARY KEY,
        count integer NOT NULL,
        reset_at timestamptz NOT NULL
      );

      CREATE TABLE invitations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email text NOT NULL,
        token_hash text NOT NULL UNIQUE,
        status text NOT NULL,
        expires_at timestamptz NOT NULL,
        created_by uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        accepted_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX invitations_email_idx ON invitations (lower(email));

      CREATE TABLE templates (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title text NOT NULL,
        component_type text NOT NULL,
        visibility text NOT NULL,
        status text NOT NULL,
        specification jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX templates_owner_idx ON templates (owner_id, created_at DESC);
      CREATE INDEX templates_public_idx ON templates (visibility, status);

      CREATE TABLE template_versions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        template_id uuid NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
        version integer NOT NULL,
        specification jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (template_id, version)
      );

      CREATE TABLE generation_usage (
        user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        input_tokens bigint NOT NULL DEFAULT 0,
        output_tokens bigint NOT NULL DEFAULT 0,
        generations integer NOT NULL DEFAULT 0,
        credits_used integer NOT NULL DEFAULT 0
      );

      CREATE TABLE generation_history (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        prompt text NOT NULL,
        style text,
        component_type text NOT NULL,
        specification jsonb NOT NULL,
        input_tokens integer NOT NULL DEFAULT 0,
        output_tokens integer NOT NULL DEFAULT 0,
        credits_used integer NOT NULL DEFAULT 0,
        template_id uuid REFERENCES templates(id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX generation_history_user_idx ON generation_history (user_id, created_at DESC);

      CREATE TABLE requirements_projects (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title text NOT NULL,
        input_text text NOT NULL,
        consent_recorded boolean NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX requirements_projects_owner_idx ON requirements_projects (owner_id, created_at DESC);

      CREATE TABLE requirement_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        project_id uuid NOT NULL REFERENCES requirements_projects(id) ON DELETE CASCADE,
        title text NOT NULL,
        description text NOT NULL,
        type text NOT NULL,
        status text NOT NULL,
        confidence real NOT NULL,
        uncertainty jsonb NOT NULL DEFAULT '[]',
        sources jsonb NOT NULL DEFAULT '[]',
        story_points integer,
        story_point_reason text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX requirement_items_project_idx ON requirement_items (project_id, created_at);

      CREATE TABLE sites (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        domain text NOT NULL UNIQUE,
        site_key text NOT NULL UNIQUE,
        verification_token text NOT NULL,
        verified_at timestamptz,
        verified_via text,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX sites_owner_idx ON sites (owner_id);

      CREATE TABLE deployments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        site_id uuid NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
        template_id uuid NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
        name text NOT NULL,
        placement jsonb NOT NULL,
        enabled boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX deployments_site_idx ON deployments (site_id);

      CREATE TABLE embeddings (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        kind text NOT NULL,
        ref_id text NOT NULL,
        owner_id uuid REFERENCES users(id) ON DELETE CASCADE,
        content text NOT NULL,
        content_hash text NOT NULL,
        model text NOT NULL,
        payload jsonb NOT NULL DEFAULT '{}',
        embedding vector(${EMBEDDING_DIMENSIONS}) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (kind, ref_id)
      );
      CREATE INDEX embeddings_owner_idx ON embeddings (owner_id);
      CREATE INDEX embeddings_vector_idx ON embeddings USING hnsw (embedding vector_cosine_ops);
    `,
  },
  {
    id: 2,
    name: "user suspension",
    sql: `
      ALTER TABLE users ADD COLUMN disabled_at timestamptz;
    `,
  },
  {
    id: 3,
    name: "local development sites",
    sql: `
      -- Real domains stay globally unique. Local addresses (localhost:5173, 127.0.0.1:3000...)
      -- cannot be owned by anyone, so each user may link their own copy.
      ALTER TABLE sites DROP CONSTRAINT IF EXISTS sites_domain_key;
      CREATE UNIQUE INDEX sites_public_domain_key ON sites (lower(domain))
        WHERE domain !~ '^(localhost|127(\\.[0-9]{1,3}){3}|\\[::1\\]|[a-z0-9-]+(\\.[a-z0-9-]+)*\\.localhost)(:[0-9]+)?$';
      CREATE UNIQUE INDEX sites_owner_domain_key ON sites (owner_id, lower(domain));
    `,
  },
];
