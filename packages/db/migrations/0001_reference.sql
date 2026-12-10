-- Increment 2: product/process reference data and stable characteristics.
-- Demo values are not normative. Customer symbols and characteristic classes
-- are tenant-configurable data, not hard-coded standards.

CREATE TABLE projects (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  site_id uuid REFERENCES sites (id) ON DELETE SET NULL,
  code text NOT NULL,
  name text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX projects_tenant_code_unique ON projects (tenant_id, code);
CREATE INDEX projects_tenant_idx ON projects (tenant_id);

CREATE TABLE products (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX products_tenant_code_unique ON products (tenant_id, code);
CREATE INDEX products_tenant_idx ON products (tenant_id);

CREATE TABLE product_revisions (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  project_id uuid REFERENCES projects (id) ON DELETE SET NULL,
  site_id uuid REFERENCES sites (id) ON DELETE SET NULL,
  revision text NOT NULL,
  label text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'superseded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX product_revisions_product_revision_unique
  ON product_revisions (product_id, revision);
CREATE INDEX product_revisions_tenant_idx ON product_revisions (tenant_id);
CREATE INDEX product_revisions_project_idx ON product_revisions (project_id);

CREATE TABLE processes (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  product_revision_id uuid NOT NULL REFERENCES product_revisions (id) ON DELETE CASCADE,
  site_id uuid REFERENCES sites (id) ON DELETE SET NULL,
  code text NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX processes_revision_code_unique ON processes (product_revision_id, code);
CREATE INDEX processes_tenant_idx ON processes (tenant_id);
CREATE INDEX processes_revision_idx ON processes (product_revision_id);

CREATE TABLE process_steps (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  process_id uuid NOT NULL REFERENCES processes (id) ON DELETE CASCADE,
  sequence integer NOT NULL CHECK (sequence > 0),
  code text NOT NULL,
  name text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX process_steps_process_sequence_unique ON process_steps (process_id, sequence);
CREATE UNIQUE INDEX process_steps_process_code_unique ON process_steps (process_id, code);
CREATE INDEX process_steps_tenant_idx ON process_steps (tenant_id);
CREATE INDEX process_steps_process_idx ON process_steps (process_id);

CREATE TABLE work_element_categories (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  code text NOT NULL,
  label text NOT NULL,
  description text,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX work_element_categories_tenant_code_unique
  ON work_element_categories (tenant_id, code);
CREATE INDEX work_element_categories_tenant_idx ON work_element_categories (tenant_id);

CREATE TABLE work_elements (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  process_step_id uuid NOT NULL REFERENCES process_steps (id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES work_element_categories (id) ON DELETE RESTRICT,
  name text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX work_elements_step_category_name_unique
  ON work_elements (process_step_id, category_id, name);
CREATE INDEX work_elements_tenant_idx ON work_elements (tenant_id);
CREATE INDEX work_elements_step_idx ON work_elements (process_step_id);

CREATE TABLE characteristic_classes (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  code text NOT NULL,
  label text NOT NULL,
  description text,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX characteristic_classes_tenant_code_unique
  ON characteristic_classes (tenant_id, code);
CREATE INDEX characteristic_classes_tenant_idx ON characteristic_classes (tenant_id);

CREATE TABLE customer_symbols (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  code text NOT NULL,
  label text NOT NULL,
  description text,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX customer_symbols_tenant_code_unique ON customer_symbols (tenant_id, code);
CREATE INDEX customer_symbols_tenant_idx ON customer_symbols (tenant_id);

CREATE TABLE characteristics (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  product_revision_id uuid NOT NULL REFERENCES product_revisions (id) ON DELETE RESTRICT,
  class_id uuid NOT NULL REFERENCES characteristic_classes (id) ON DELETE RESTRICT,
  customer_symbol_id uuid REFERENCES customer_symbols (id) ON DELETE SET NULL,
  code text NOT NULL,
  name text NOT NULL,
  description text,
  unit text,
  nominal_value double precision,
  lower_limit double precision,
  upper_limit double precision,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (lower_limit IS NULL OR upper_limit IS NULL OR lower_limit <= upper_limit)
);

CREATE UNIQUE INDEX characteristics_tenant_code_unique ON characteristics (tenant_id, code);
CREATE INDEX characteristics_tenant_idx ON characteristics (tenant_id);
CREATE INDEX characteristics_revision_idx ON characteristics (product_revision_id);

CREATE TABLE characteristic_process_links (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants (id) ON DELETE CASCADE,
  characteristic_id uuid NOT NULL REFERENCES characteristics (id) ON DELETE CASCADE,
  process_step_id uuid NOT NULL REFERENCES process_steps (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX characteristic_process_links_unique
  ON characteristic_process_links (characteristic_id, process_step_id);
CREATE INDEX characteristic_process_links_tenant_idx ON characteristic_process_links (tenant_id);
CREATE INDEX characteristic_process_links_step_idx ON characteristic_process_links (process_step_id);
