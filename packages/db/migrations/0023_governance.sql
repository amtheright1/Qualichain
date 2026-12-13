ALTER TABLE tenants ADD COLUMN status text NOT NULL DEFAULT 'active'
  CHECK (status IN ('pending', 'active', 'suspended', 'archived'));
ALTER TABLE tenants ADD COLUMN onboarding_step integer NOT NULL DEFAULT 8 CHECK (onboarding_step BETWEEN 1 AND 8);
ALTER TABLE tenants ADD COLUMN profile jsonb NOT NULL DEFAULT '{}';
ALTER TABLE tenants ADD COLUMN logo text;
ALTER TABLE tenants ADD COLUMN verified_at timestamptz;
ALTER TABLE tenants ADD COLUMN requested_by uuid REFERENCES users (id);
CREATE UNIQUE INDEX tenants_pending_or_registered_identity ON tenants (lower(name), (profile->>'country'))
  WHERE requested_by IS NOT NULL AND status <> 'archived';

ALTER TABLE users ADD COLUMN email_verified boolean NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN platform_admin boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN profile jsonb NOT NULL DEFAULT '{}';
UPDATE users SET is_demo = true WHERE email LIKE '%@demo.qualichain.local';

ALTER TABLE sites ADD COLUMN status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'archived'));
ALTER TABLE sites ADD COLUMN profile jsonb NOT NULL DEFAULT '{}';
ALTER TABLE sites ADD CONSTRAINT sites_tenant_id_scope UNIQUE (tenant_id, id);
ALTER TABLE tenants ADD COLUMN access_changed_at timestamptz;
ALTER TABLE memberships ADD COLUMN scope_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE memberships ADD COLUMN access_changed_at timestamptz;
ALTER TABLE memberships ADD COLUMN status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'archived'));
ALTER TABLE memberships ADD CONSTRAINT memberships_site_scope FOREIGN KEY (tenant_id, site_id) REFERENCES sites (tenant_id, id);
ALTER TABLE memberships DROP CONSTRAINT memberships_role_check;
ALTER TABLE memberships ADD CONSTRAINT memberships_role_check CHECK (
  role IN ('admin_client', 'project_manager', 'quality_engineer', 'methods', 'operator',
  'workshop_manager', 'auditor', 'consultant', 'collaborator')
);

CREATE TABLE invitations (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  email text NOT NULL,
  first_name text NOT NULL,
  last_name text NOT NULL,
  job_title text NOT NULL DEFAULT '',
  message text NOT NULL DEFAULT '',
  administrator boolean NOT NULL DEFAULT false,
  locale text NOT NULL CHECK (locale IN ('fr','en')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  UNIQUE (tenant_id, id)
);

CREATE UNIQUE INDEX invitations_pending_email ON invitations (tenant_id, email) WHERE status = 'pending';

CREATE TABLE invitation_sites (
  tenant_id uuid NOT NULL,
  invitation_id uuid NOT NULL,
  site_id uuid NOT NULL,
  PRIMARY KEY (invitation_id, site_id),
  FOREIGN KEY (tenant_id, invitation_id) REFERENCES invitations (tenant_id, id),
  FOREIGN KEY (tenant_id, site_id) REFERENCES sites (tenant_id, id)
);

CREATE TABLE account_tokens (
  token_hash text PRIMARY KEY,
  purpose text NOT NULL CHECK (purpose IN ('verify','invite','reset','email_change')),
  user_id uuid REFERENCES users (id),
  tenant_id uuid REFERENCES tenants (id),
  invitation_id uuid,
  email text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  FOREIGN KEY (tenant_id, invitation_id) REFERENCES invitations (tenant_id, id)
);
CREATE INDEX account_tokens_user_purpose ON account_tokens (user_id, purpose);
CREATE INDEX account_tokens_invitation ON account_tokens (invitation_id);

CREATE TABLE auth_rate_limits (
  key text PRIMARY KEY,
  attempts integer NOT NULL,
  resets_at timestamptz NOT NULL
);

CREATE TABLE tenant_roles (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  permissions jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(permissions) = 'array'),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','archived')),
  UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX tenant_roles_name_scope ON tenant_roles (tenant_id, lower(name));

ALTER TABLE project_team_members ADD CONSTRAINT project_team_members_scope UNIQUE (tenant_id, id);
CREATE TABLE project_team_roles (
  tenant_id uuid NOT NULL,
  team_member_id uuid NOT NULL,
  role_id uuid NOT NULL,
  PRIMARY KEY (team_member_id, role_id),
  FOREIGN KEY (tenant_id, team_member_id) REFERENCES project_team_members (tenant_id, id),
  FOREIGN KEY (tenant_id, role_id) REFERENCES tenant_roles (tenant_id, id)
);
