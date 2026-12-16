-- Preserve identifiers, ancestry and approved references. Existing rows remain active.
ALTER TABLE industrial_families
  ADD COLUMN archived boolean NOT NULL DEFAULT false,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE industrial_locations
  ADD COLUMN archived boolean NOT NULL DEFAULT false,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
