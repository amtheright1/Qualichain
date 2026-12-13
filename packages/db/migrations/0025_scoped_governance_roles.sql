ALTER TABLE project_team_members ADD COLUMN role_managed boolean NOT NULL DEFAULT false;

ALTER TABLE tenant_roles ADD COLUMN scope text NOT NULL DEFAULT 'project'
  CHECK (scope IN ('organization', 'project'));

ALTER TABLE memberships ADD COLUMN industrial_access boolean NOT NULL DEFAULT true;
ALTER TABLE memberships ADD COLUMN organization_role_id uuid;
ALTER TABLE memberships ADD COLUMN suggested_project_role_id uuid;
ALTER TABLE memberships ADD FOREIGN KEY (tenant_id, organization_role_id) REFERENCES tenant_roles (tenant_id, id);
ALTER TABLE memberships ADD FOREIGN KEY (tenant_id, suggested_project_role_id) REFERENCES tenant_roles (tenant_id, id);

ALTER TABLE invitations ADD COLUMN site_scope text
  CHECK (site_scope IN ('all', 'selected', 'none'));
ALTER TABLE invitations ADD COLUMN organization_role_id uuid;
ALTER TABLE invitations ADD COLUMN suggested_project_role_id uuid;
ALTER TABLE invitations ADD FOREIGN KEY (tenant_id, organization_role_id) REFERENCES tenant_roles (tenant_id, id);
ALTER TABLE invitations ADD FOREIGN KEY (tenant_id, suggested_project_role_id) REFERENCES tenant_roles (tenant_id, id);
