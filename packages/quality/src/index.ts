export type VariableObservation = { part: string; appraiser: string; values: number[] };
export type VariableRrInput = {
  method: "anova" | "average_range";
  observations: VariableObservation[];
  ndcFactor: number;
  // Supplied and approved by the tenant; never defaulted.
  rangeConstants?: { repeatability: number; reproducibility: number; partVariation: number };
};

const nonnegative = (value: number) => Math.max(0, value);
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const variance = (values: number[]) => {
  const center = mean(values);
  return values.reduce((sum, value) => sum + (value - center) ** 2, 0);
};

/** Deterministic balanced crossed study. No acceptability threshold or standard constants are bundled. */
export function calculateVariableRr(input: VariableRrInput) {
  const rows = input.observations;
  const parts = [...new Set(rows.map((row) => row.part))];
  const appraisers = [...new Set(rows.map((row) => row.appraiser))];
  const repeats = rows[0]?.values.length;
  if (
    parts.length < 2 ||
    appraisers.length < 2 ||
    !repeats ||
    repeats < 2 ||
    rows.length !== parts.length * appraisers.length ||
    !Number.isFinite(input.ndcFactor) ||
    input.ndcFactor <= 0 ||
    rows.some(
      (row) =>
        !row.part ||
        !row.appraiser ||
        row.values.length !== repeats ||
        row.values.some((value) => !Number.isFinite(value)),
    ) ||
    new Set(rows.map((row) => `${row.part.length}:${row.part}|${row.appraiser}`)).size !==
      rows.length
  )
    throw new Error("invalid_balanced_rr_study");
  const cell = (part: string, appraiser: string) => {
    const row = rows.find((entry) => entry.part === part && entry.appraiser === appraiser);
    if (!row) throw new Error("invalid_balanced_rr_study");
    return row.values;
  };
  const all = rows.flatMap((row) => row.values);
  const grand = mean(all);
  const partMeans = parts.map((part) =>
    mean(appraisers.flatMap((appraiser) => cell(part, appraiser))),
  );
  const operatorMeans = appraisers.map((appraiser) =>
    mean(parts.flatMap((part) => cell(part, appraiser))),
  );
  let ev: number, av: number, pv: number;
  if (input.method === "anova") {
    const ssPart = appraisers.length * repeats * variance(partMeans);
    const ssAppraiser = parts.length * repeats * variance(operatorMeans);
    const ssInteraction =
      repeats *
      rows.reduce((sum, row) => {
        const delta =
          mean(row.values) -
          (partMeans[parts.indexOf(row.part)] ?? Number.NaN) -
          (operatorMeans[appraisers.indexOf(row.appraiser)] ?? Number.NaN) +
          grand;
        return sum + delta ** 2;
      }, 0);
    const ssRepeat = rows.reduce((sum, row) => sum + variance(row.values), 0);
    const msRepeat = ssRepeat / (parts.length * appraisers.length * (repeats - 1));
    const msInteraction = ssInteraction / ((parts.length - 1) * (appraisers.length - 1));
    ev = msRepeat;
    av =
      nonnegative(
        (ssAppraiser / (appraisers.length - 1) - msInteraction) / (parts.length * repeats),
      ) + nonnegative((msInteraction - msRepeat) / repeats);
    pv = nonnegative((ssPart / (parts.length - 1) - msInteraction) / (appraisers.length * repeats));
  } else if (input.method === "average_range") {
    const constants = input.rangeConstants;
    if (
      !constants ||
      Object.values(constants).some((value) => !Number.isFinite(value) || value <= 0)
    )
      throw new Error("range_constants_required");
    const avgRange = mean(rows.map((row) => Math.max(...row.values) - Math.min(...row.values)));
    const appraiserRange = Math.max(...operatorMeans) - Math.min(...operatorMeans);
    const partRange = Math.max(...partMeans) - Math.min(...partMeans);
    ev = (avgRange * constants.repeatability) ** 2;
    av = nonnegative(
      (appraiserRange * constants.reproducibility) ** 2 - ev / (parts.length * repeats),
    );
    pv = (partRange * constants.partVariation) ** 2;
  } else throw new Error("invalid_rr_method");
  const rr = Math.sqrt(ev + av),
    partVariation = Math.sqrt(pv);
  const total = Math.hypot(rr, partVariation);
  return {
    method: input.method,
    repeatabilityVariance: ev,
    reproducibilityVariance: av,
    partVariance: pv,
    percentRr: total === 0 ? null : (100 * rr) / total,
    ndc: rr === 0 ? null : Math.floor((input.ndcFactor * partVariation) / rr),
    // Explicit "undefined" if denominator vanishes; never assert acceptability.
    conclusion: "unvalidated" as const,
  };
}

const sampleStandardDeviation = (values: number[]) => {
  if (values.length < 2) return null;
  return Math.sqrt(variance(values) / (values.length - 1));
};

/** Exploratory only: no t critical value or acceptance threshold is bundled. */
export function calculateBias(input: { reference: number; measurements: number[] }) {
  if (
    !Number.isFinite(input.reference) ||
    input.measurements.length < 2 ||
    input.measurements.some((value) => !Number.isFinite(value))
  )
    throw new Error("invalid_bias_study");
  const valueMean = mean(input.measurements);
  const deviation = sampleStandardDeviation(input.measurements);
  const standardError =
    deviation === null ? null : deviation / Math.sqrt(input.measurements.length);
  return {
    reference: input.reference,
    mean: valueMean,
    bias: valueMean - input.reference,
    standardDeviation: deviation,
    standardError,
    tStatistic:
      standardError === null || standardError === 0
        ? null
        : (valueMean - input.reference) / standardError,
    sampleSize: input.measurements.length,
    conclusion: "unvalidated" as const,
  };
}

function linearRegression(points: { x: number; y: number }[]) {
  const xMean = mean(points.map((point) => point.x));
  const yMean = mean(points.map((point) => point.y));
  const sxx = points.reduce((sum, point) => sum + (point.x - xMean) ** 2, 0);
  if (sxx === 0) throw new Error("invalid_study_range");
  const slope = points.reduce((sum, point) => sum + (point.x - xMean) * (point.y - yMean), 0) / sxx;
  const intercept = yMean - slope * xMean;
  const residuals = points.map((point) => point.y - (intercept + slope * point.x));
  const ssRes = residuals.reduce((sum, residual) => sum + residual ** 2, 0);
  const ssTot = points.reduce((sum, point) => sum + (point.y - yMean) ** 2, 0);
  return {
    slope,
    intercept,
    rSquared: ssTot === 0 ? null : 1 - ssRes / ssTot,
    residualStandardDeviation: points.length > 2 ? Math.sqrt(ssRes / (points.length - 2)) : null,
  };
}

/** Exploratory only: no linearity acceptance threshold or reference dataset is bundled. */
export function calculateLinearity(input: {
  references: { reference: number; measurements: number[] }[];
}) {
  if (
    input.references.length < 2 ||
    new Set(input.references.map((group) => group.reference)).size !== input.references.length ||
    input.references.some(
      (group) =>
        !Number.isFinite(group.reference) ||
        group.measurements.length < 1 ||
        group.measurements.some((value) => !Number.isFinite(value)),
    )
  )
    throw new Error("invalid_linearity_study");
  const groups = input.references.map((group) => ({
    reference: group.reference,
    mean: mean(group.measurements),
    bias: mean(group.measurements) - group.reference,
    sampleSize: group.measurements.length,
  }));
  return {
    groups,
    ...linearRegression(groups.map((group) => ({ x: group.reference, y: group.bias }))),
    conclusion: "unvalidated" as const,
  };
}

/** Exploratory only: no stability acceptance threshold or reference dataset is bundled. */
export function calculateStability(input: { series: { at: string; measurements: number[] }[] }) {
  if (
    input.series.length < 2 ||
    input.series.some(
      (point) =>
        Number.isNaN(Date.parse(point.at)) ||
        point.measurements.length < 1 ||
        point.measurements.some((value) => !Number.isFinite(value)),
    )
  )
    throw new Error("invalid_stability_study");
  const ordered = [...input.series].sort(
    (left, right) => Date.parse(left.at) - Date.parse(right.at),
  );
  if (
    ordered.some(
      (point, index) =>
        index > 0 && Date.parse(point.at) <= Date.parse(ordered[index - 1]?.at ?? ""),
    )
  )
    throw new Error("invalid_stability_study");
  const origin = Date.parse(ordered[0]?.at ?? "");
  const points = ordered.map((point) => ({
    at: point.at,
    mean: mean(point.measurements),
    sampleSize: point.measurements.length,
  }));
  return {
    points,
    ...linearRegression(
      points.map((point) => ({ x: (Date.parse(point.at) - origin) / 86_400_000, y: point.mean })),
    ),
    conclusion: "unvalidated" as const,
  };
}

export type AttributeTrial = {
  part: string;
  appraiser: string;
  trial: number;
  reference: string;
  result: string;
};

/** Pooled Cohen agreement against reference, not inter-rater Fleiss kappa. */
export function calculateAttributeAgreement(trials: AttributeTrial[]) {
  if (
    !trials.length ||
    trials.some(
      (row) =>
        !row.part ||
        !row.appraiser ||
        !row.reference ||
        !row.result ||
        !Number.isInteger(row.trial) ||
        row.trial < 1,
    )
  )
    throw new Error("invalid_attribute_trials");
  const keys = trials.map((row) => JSON.stringify([row.part, row.appraiser, row.trial]));
  if (new Set(keys).size !== keys.length) throw new Error("duplicate_attribute_trial");
  const references = new Map<string, string>();
  for (const row of trials) {
    if (references.has(row.part) && references.get(row.part) !== row.reference)
      throw new Error("inconsistent_reference");
    references.set(row.part, row.reference);
  }
  const labels = [...new Set(trials.flatMap((row) => [row.reference, row.result]))];
  const confusion = labels.map((reference) => ({
    reference,
    counts: labels.map((result) => ({
      result,
      count: trials.filter((row) => row.reference === reference && row.result === result).length,
    })),
  }));
  const agreement = trials.filter((row) => row.reference === row.result).length / trials.length;
  const chance = labels.reduce(
    (sum, label) =>
      sum +
      (trials.filter((row) => row.reference === label).length / trials.length) *
        (trials.filter((row) => row.result === label).length / trials.length),
    0,
  );
  return {
    agreement,
    kappa: chance === 1 ? null : (agreement - chance) / (1 - chance),
    confusion,
    conclusion: "unvalidated" as const,
  };
}

export type SpcRuleKind =
  | "beyond_limits"
  | "same_side"
  | "trend"
  | "alternating"
  | "beyond_sigma"
  | "inside_sigma"
  | "outside_sigma";

export type SpcRule = {
  id: string;
  kind: SpcRuleKind;
  params: Record<string, number>;
  enabled?: boolean;
};

export type SpcSignal = {
  ruleId: string;
  kind: SpcRuleKind;
  indices: number[];
  explanationKey: string;
  params: Record<string, number>;
};

const finiteNumber = (value: number) => Number.isFinite(value);
const positiveInteger = (value: number | undefined): value is number =>
  value !== undefined && Number.isInteger(value) && value >= 1;

/**
 * Deterministic rule engine. Every run length, window and sigma multiple is
 * supplied by the tenant; no Western Electric or Nelson value is bundled.
 */
export function evaluateSpcRules(input: {
  values: number[];
  centerline: number;
  sigma: number;
  ucl?: number;
  lcl?: number;
  rules: SpcRule[];
}) {
  if (
    !input.values.length ||
    input.values.some((value) => !finiteNumber(value)) ||
    !finiteNumber(input.centerline) ||
    !finiteNumber(input.sigma) ||
    input.sigma < 0 ||
    input.rules.some((rule) => !rule.id || !rule.kind)
  )
    throw new Error("invalid_spc_rule_input");
  const signals: SpcSignal[] = [];
  const push = (rule: SpcRule, indices: number[]) => {
    if (!indices.length) return;
    signals.push({
      ruleId: rule.id,
      kind: rule.kind,
      indices,
      explanationKey: `spc.rule.${rule.kind}`,
      params: rule.params,
    });
  };
  for (const rule of input.rules) {
    if (rule.enabled === false) continue;
    const { params } = rule;
    switch (rule.kind) {
      case "beyond_limits": {
        const upper =
          input.ucl ??
          (params.sigmaMultiple === undefined
            ? undefined
            : input.centerline + params.sigmaMultiple * input.sigma);
        const lower =
          input.lcl ??
          (params.sigmaMultiple === undefined
            ? undefined
            : input.centerline - params.sigmaMultiple * input.sigma);
        if (
          upper === undefined ||
          lower === undefined ||
          !finiteNumber(upper) ||
          !finiteNumber(lower)
        )
          throw new Error("invalid_spc_rule_input");
        input.values.forEach((value, index) => {
          if (value > upper || value < lower) push(rule, [index]);
        });
        break;
      }
      case "same_side": {
        const runLength = params.runLength;
        if (!positiveInteger(runLength)) throw new Error("invalid_spc_rule_input");
        for (let start = 0; start + runLength <= input.values.length; start += 1) {
          const window = input.values.slice(start, start + runLength);
          if (
            window.every((value) => value > input.centerline) ||
            window.every((value) => value < input.centerline)
          ) {
            push(
              rule,
              window.map((_, offset) => start + offset),
            );
            start += runLength - 1;
          }
        }
        break;
      }
      case "trend": {
        const runLength = params.runLength;
        if (!positiveInteger(runLength) || runLength < 2) throw new Error("invalid_spc_rule_input");
        for (let start = 0; start + runLength <= input.values.length; start += 1) {
          const window = input.values.slice(start, start + runLength);
          const increasing = window.every(
            (value, offset) => offset === 0 || value > (window[offset - 1] ?? value),
          );
          const decreasing = window.every(
            (value, offset) => offset === 0 || value < (window[offset - 1] ?? value),
          );
          if (increasing || decreasing) {
            push(
              rule,
              window.map((_, offset) => start + offset),
            );
            start += runLength - 1;
          }
        }
        break;
      }
      case "alternating": {
        const runLength = params.runLength;
        if (!positiveInteger(runLength) || runLength < 3) throw new Error("invalid_spc_rule_input");
        for (let start = 0; start + runLength <= input.values.length; start += 1) {
          const window = input.values.slice(start, start + runLength);
          const directions = window
            .slice(1)
            .map((value, offset) => Math.sign(value - (window[offset] ?? value)));
          const alternating =
            directions.every((direction) => direction !== 0) &&
            directions.every(
              (direction, offset) => offset === 0 || direction === -(directions[offset - 1] ?? 0),
            );
          if (alternating) {
            push(
              rule,
              window.map((_, offset) => start + offset),
            );
            start += runLength - 1;
          }
        }
        break;
      }
      case "inside_sigma":
      case "outside_sigma": {
        const { runLength, sigmaMultiple } = params;
        if (
          !positiveInteger(runLength) ||
          !sigmaMultiple ||
          !finiteNumber(sigmaMultiple) ||
          sigmaMultiple <= 0
        )
          throw new Error("invalid_spc_rule_input");
        if (input.sigma === 0) break;
        const width = sigmaMultiple * input.sigma;
        for (let start = 0; start + runLength <= input.values.length; start++) {
          const window = input.values.slice(start, start + runLength);
          const hit =
            rule.kind === "inside_sigma"
              ? window.every((x) => Math.abs(x - input.centerline) <= width)
              : window.every((x) => Math.abs(x - input.centerline) > width) &&
                window.some((x) => x < input.centerline) &&
                window.some((x) => x > input.centerline);
          if (hit) {
            push(
              rule,
              window.map((_, i) => i + start),
            );
            start += runLength - 1;
          }
        }
        break;
      }
      case "beyond_sigma": {
        const { n, m, sigmaMultiple } = params;
        if (
          !positiveInteger(n) ||
          !positiveInteger(m) ||
          n > m ||
          sigmaMultiple === undefined ||
          !finiteNumber(sigmaMultiple) ||
          sigmaMultiple <= 0
        )
          throw new Error("invalid_spc_rule_input");
        if (input.sigma === 0) break;
        for (let start = 0; start + m <= input.values.length; start += 1) {
          const window = input.values.slice(start, start + m);
          const above = window
            .map((value, offset) => ({
              value,
              index: start + offset,
            }))
            .filter(({ value }) => value - input.centerline >= sigmaMultiple * input.sigma)
            .map(({ index }) => index);
          const below = window
            .map((value, offset) => ({
              value,
              index: start + offset,
            }))
            .filter(({ value }) => input.centerline - value >= sigmaMultiple * input.sigma)
            .map(({ index }) => index);
          const indices = above.length >= n ? above : below.length >= n ? below : null;
          if (indices) {
            push(rule, indices);
            start += m - 1;
          }
        }
        break;
      }
      default:
        throw new Error("invalid_spc_rule_kind");
    }
  }
  return {
    signals: signals.sort((left, right) => (left.indices[0] ?? 0) - (right.indices[0] ?? 0)),
    conclusion: "unvalidated" as const,
  };
}

export type XbarRConstants = { a2: number; d2: number; d3: number; d4: number };
export type IndividualsConstants = { e2: number; d2: number; d3: number; d4: number };
export type XbarSConstants = { c4: number; sigmaMultiplier: number; subgroupSize: number };

export function validXbarSConstants(
  constants: Record<string, number>,
): constants is XbarSConstants {
  const { c4, sigmaMultiplier, subgroupSize } = constants;
  return (
    c4 !== undefined &&
    c4 > 0 &&
    c4 < 1 &&
    sigmaMultiplier !== undefined &&
    finiteNumber(sigmaMultiplier) &&
    sigmaMultiplier > 0 &&
    subgroupSize !== undefined &&
    Number.isInteger(subgroupSize) &&
    subgroupSize >= 2
  );
}

const assertConstants = (constants: Record<string, number>, keys: string[]) => {
  if (
    keys.some((key) => !finiteNumber(constants[key] ?? Number.NaN)) ||
    (constants.d2 ?? 0) <= 0 ||
    (constants.d3 ?? 0) < 0 ||
    (constants.d4 ?? 0) < (constants.d3 ?? 0)
  )
    throw new Error("invalid_spc_constants");
};

/** X-bar/R chart. A2, d2, D3 and D4 are tenant-supplied, never defaulted. */
export function calculateXbarR(input: { subgroups: number[][]; constants: XbarRConstants }) {
  const size = input.subgroups[0]?.length ?? 0;
  if (
    input.subgroups.length < 2 ||
    size < 2 ||
    input.subgroups.some(
      (subgroup) => subgroup.length !== size || subgroup.some((value) => !finiteNumber(value)),
    ) ||
    !finiteNumber(input.constants.a2) ||
    input.constants.a2 < 0
  )
    throw new Error("invalid_xbar_r_study");
  assertConstants(input.constants, ["a2", "d2", "d3", "d4"]);
  const means = input.subgroups.map((subgroup) => mean(subgroup));
  const ranges = input.subgroups.map((subgroup) => Math.max(...subgroup) - Math.min(...subgroup));
  const centerline = mean(means);
  const rBar = mean(ranges);
  const sigma = rBar / input.constants.d2;
  return {
    method: "xbar_r" as const,
    centerline,
    ucl: centerline + input.constants.a2 * rBar,
    lcl: centerline - input.constants.a2 * rBar,
    sigma,
    points: means.map((value, index) => ({ index, value, range: ranges[index] ?? null })),
    secondary: {
      centerline: rBar,
      ucl: input.constants.d4 * rBar,
      lcl: input.constants.d3 * rBar,
    },
    constants: input.constants,
    conclusion: "unvalidated" as const,
  };
}

/** Average and sample standard deviation charts using a tenant-supplied c4 and limit multiplier. */
export function calculateXbarS(input: { subgroups: number[][]; constants: XbarSConstants }) {
  const { subgroups, constants } = input;
  if (
    !validXbarSConstants(constants) ||
    subgroups.length < 2 ||
    subgroups.some((group) => group.length !== constants.subgroupSize || !group.every(finiteNumber))
  )
    throw new Error("invalid_xbar_s_study");
  const means = subgroups.map(mean);
  const deviations = subgroups.map((group) => Math.sqrt(variance(group) / (group.length - 1)));
  const centerline = mean(means);
  const sBar = mean(deviations);
  const sigma = sBar / constants.c4;
  const meanSigma = sigma / Math.sqrt(constants.subgroupSize);
  const deviationSigma = sigma * Math.sqrt(1 - constants.c4 ** 2);
  const meanBand = meanSigma * constants.sigmaMultiplier;
  const deviationBand = deviationSigma * constants.sigmaMultiplier;
  if (
    ![
      centerline,
      sBar,
      sigma,
      centerline + meanBand,
      centerline - meanBand,
      sBar + deviationBand,
    ].every(finiteNumber)
  )
    throw new Error("invalid_xbar_s_study");
  return {
    method: "xbar_s" as const,
    centerline,
    ucl: centerline + meanBand,
    lcl: centerline - meanBand,
    sigma,
    meanSigma,
    points: means.map((value, index) => ({ index, value, standardDeviation: deviations[index] })),
    secondary: {
      centerline: sBar,
      ucl: sBar + deviationBand,
      lcl: Math.max(0, sBar - deviationBand),
    },
    constants,
    conclusion: "unvalidated" as const,
  };
}

/** Individuals/X-MR chart. E2, d2, D3 and D4 are tenant-supplied, never defaulted. */
export function calculateIndividuals(input: { values: number[]; constants: IndividualsConstants }) {
  if (
    input.values.length < 2 ||
    input.values.some((value) => !finiteNumber(value)) ||
    !finiteNumber(input.constants.e2) ||
    input.constants.e2 < 0
  )
    throw new Error("invalid_individuals_study");
  assertConstants(input.constants, ["e2", "d2", "d3", "d4"]);
  const centerline = mean(input.values);
  const movingRanges = input.values
    .slice(1)
    .map((value, index) => Math.abs(value - (input.values[index] ?? value)));
  const mrBar = mean(movingRanges);
  return {
    method: "individuals" as const,
    centerline,
    ucl: centerline + input.constants.e2 * mrBar,
    lcl: centerline - input.constants.e2 * mrBar,
    sigma: mrBar / input.constants.d2,
    points: input.values.map((value, index) => ({
      index,
      value,
      movingRange: index === 0 ? null : (movingRanges[index - 1] ?? null),
    })),
    secondary: {
      centerline: mrBar,
      ucl: input.constants.d4 * mrBar,
      lcl: input.constants.d3 * mrBar,
    },
    constants: input.constants,
    conclusion: "unvalidated" as const,
  };
}

/**
 * Capability indices. sigmaWithin is supplied by the caller from tenant-approved
 * constants; no threshold, verdict or Pp/Ppk acceptance rule is bundled.
 */
export function calculateCapability(input: {
  values: number[];
  lowerSpec?: number;
  upperSpec?: number;
  sigmaWithin: number;
}) {
  if (
    input.values.length < 2 ||
    input.values.some((value) => !finiteNumber(value)) ||
    !finiteNumber(input.sigmaWithin) ||
    input.sigmaWithin <= 0 ||
    (input.lowerSpec !== undefined && !finiteNumber(input.lowerSpec)) ||
    (input.upperSpec !== undefined && !finiteNumber(input.upperSpec)) ||
    (input.lowerSpec !== undefined &&
      input.upperSpec !== undefined &&
      input.lowerSpec >= input.upperSpec)
  )
    throw new Error("invalid_capability_study");
  const valueMean = mean(input.values);
  const sigmaOverall = sampleStandardDeviation(input.values) ?? Number.NaN;
  const cp =
    input.lowerSpec !== undefined && input.upperSpec !== undefined
      ? (input.upperSpec - input.lowerSpec) / (6 * input.sigmaWithin)
      : null;
  const cpu =
    input.upperSpec !== undefined ? (input.upperSpec - valueMean) / (3 * input.sigmaWithin) : null;
  const cpl =
    input.lowerSpec !== undefined ? (valueMean - input.lowerSpec) / (3 * input.sigmaWithin) : null;
  const pp =
    input.lowerSpec !== undefined && input.upperSpec !== undefined
      ? (input.upperSpec - input.lowerSpec) / (6 * sigmaOverall)
      : null;
  const ppu =
    input.upperSpec !== undefined ? (input.upperSpec - valueMean) / (3 * sigmaOverall) : null;
  const ppl =
    input.lowerSpec !== undefined ? (valueMean - input.lowerSpec) / (3 * sigmaOverall) : null;
  return {
    mean: valueMean,
    sampleSize: input.values.length,
    sigmaWithin: input.sigmaWithin,
    sigmaOverall,
    cp,
    cpu,
    cpl,
    cpk: cpu !== null && cpl !== null ? Math.min(cpu, cpl) : null,
    pp,
    ppu,
    ppl,
    ppk: ppu !== null && ppl !== null ? Math.min(ppu, ppl) : null,
    conclusion: "unvalidated" as const,
  };
}

export function calculateHistogram(values: readonly number[]) {
  if (!values.length || values.some((value) => !finiteNumber(value))) {
    throw new Error("invalid_histogram");
  }
  let minimum = Infinity;
  let maximum = -Infinity;
  for (const value of values) {
    minimum = Math.min(minimum, value);
    maximum = Math.max(maximum, value);
  }
  const range = maximum - minimum;
  const bins = Math.min(24, Math.ceil(Math.sqrt(values.length)));
  const width = range / bins;
  if (!Number.isFinite(width) || !width || minimum + width === minimum) {
    return [{ lower: minimum, upper: maximum, count: values.length }];
  }
  const bounds = Array.from({ length: bins + 1 }, (_, index) =>
    index === bins ? maximum : minimum + width * index,
  );
  const counts = Array.from({ length: bins }, () => 0);
  for (const value of values) {
    const upperIndex = bounds.findIndex((bound) => bound > value);
    const index = upperIndex < 0 ? bins - 1 : upperIndex - 1;
    counts[index] = (counts[index] ?? 0) + 1;
  }
  return counts.map((count, index) => ({
    lower: bounds[index] ?? minimum,
    upper: bounds[index + 1] ?? maximum,
    count,
  }));
}

/**
 * Jarque-Bera statistic with the exact chi-square (2 df) survival function.
 * Reported as a diagnostic only; no normality threshold or verdict is bundled.
 */
export function calculateNormality(input: { values: number[] }) {
  if (input.values.length < 3 || input.values.some((value) => !finiteNumber(value)))
    throw new Error("invalid_normality_study");
  const n = input.values.length;
  const valueMean = mean(input.values);
  const m2 = variance(input.values) / n;
  if (m2 === 0)
    return {
      method: "jarque_bera" as const,
      statistic: null,
      skewness: null,
      kurtosis: null,
      pValue: null,
      sampleSize: n,
      conclusion: "unvalidated" as const,
    };
  const m3 = input.values.reduce((sum, value) => sum + (value - valueMean) ** 3, 0) / n;
  const m4 = input.values.reduce((sum, value) => sum + (value - valueMean) ** 4, 0) / n;
  const skewness = m3 / m2 ** 1.5;
  const kurtosis = m4 / m2 ** 2;
  const statistic = (n / 6) * (skewness ** 2 + (kurtosis - 3) ** 2 / 4);
  return {
    method: "jarque_bera" as const,
    statistic,
    skewness,
    kurtosis,
    pValue: Math.exp(-statistic / 2),
    sampleSize: n,
    conclusion: "unvalidated" as const,
  };
}
export {
  type AttributeChartKind,
  type AttributeObservation,
  attributeChartKinds,
  attributeCountKind,
  calculateAttributeChart,
  isAttributeChartKind,
} from "./spc-attributes";
