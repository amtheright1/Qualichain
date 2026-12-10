-- 0008 may already be applied locally: an unscored failure mode has no invented O/D.
ALTER TABLE fmea_failure_modes ALTER COLUMN occurrence DROP NOT NULL;
ALTER TABLE fmea_failure_modes ALTER COLUMN detection DROP NOT NULL;
