ALTER TABLE spc_rule_sets DROP CONSTRAINT spc_rule_sets_chart_kind_check;
ALTER TABLE spc_rule_sets ADD CONSTRAINT spc_rule_sets_chart_kind_check
  CHECK (chart_kind IN ('xbar_r', 'xbar_s', 'individuals'));
ALTER TABLE spc_evaluations DROP CONSTRAINT spc_evaluations_chart_kind_check;
ALTER TABLE spc_evaluations ADD CONSTRAINT spc_evaluations_chart_kind_check
  CHECK (chart_kind IN ('xbar_r', 'xbar_s', 'individuals'));
