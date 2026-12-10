-- Incrément 10: bias, linearity and stability study kinds. No thresholds or reference data bundled.
ALTER TABLE msa_studies DROP CONSTRAINT IF EXISTS msa_studies_kind_check;
ALTER TABLE msa_studies ADD CONSTRAINT msa_studies_kind_check
  CHECK (kind IN ('anova','average_range','attribute','bias','linearity','stability'));
