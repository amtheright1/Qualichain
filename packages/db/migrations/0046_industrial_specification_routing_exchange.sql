ALTER TABLE industrial_imports DROP CONSTRAINT industrial_imports_category_check;
ALTER TABLE industrial_imports ADD CONSTRAINT industrial_imports_category_check
  CHECK (category IN ('article','customer','supplier','family','unit','resource','bom','specification','routing'));
