export const attributeChartKinds = ["p", "np", "c", "u"] as const;
export type AttributeChartKind = (typeof attributeChartKinds)[number];
export type AttributeObservation = { count: number; sampleSize: number };

export function isAttributeChartKind(value: string): value is AttributeChartKind {
  return attributeChartKinds.some((kind) => kind === value);
}

export function attributeCountKind(kind: AttributeChartKind) {
  return kind === "p" || kind === "np" ? "nonconforming" : "nonconformities";
}

/** Shewhart attribute chart estimates for independently inspected units under comparable conditions. */
export function calculateAttributeChart(input: {
  kind: AttributeChartKind;
  subgroups: AttributeObservation[];
  sigmaMultiplier: number;
}) {
  const { kind, subgroups, sigmaMultiplier } = input;
  const countsUnits = attributeCountKind(kind) === "nonconforming";
  const firstSize = subgroups[0]?.sampleSize;
  if (
    !isAttributeChartKind(kind) ||
    !Number.isFinite(sigmaMultiplier) ||
    sigmaMultiplier <= 0 ||
    subgroups.length < 2 ||
    subgroups.some(
      ({ count, sampleSize }) =>
        !Number.isSafeInteger(count) ||
        count < 0 ||
        !Number.isSafeInteger(sampleSize) ||
        sampleSize < 1 ||
        (countsUnits && count > sampleSize) ||
        ((kind === "np" || kind === "c") && sampleSize !== firstSize),
    )
  )
    throw new Error("invalid_attribute_chart");

  const totalSize = subgroups.reduce((sum, group) => sum + group.sampleSize, 0);
  const totalCount = subgroups.reduce((sum, group) => sum + group.count, 0);
  if (!Number.isSafeInteger(totalSize) || !Number.isSafeInteger(totalCount))
    throw new Error("invalid_attribute_chart");
  const pooledRate = totalCount / totalSize;
  const points = subgroups.map(({ count, sampleSize }, index) => {
    const rateChart = kind === "p" || kind === "u";
    const value = rateChart ? count / sampleSize : count;
    const centerline = rateChart ? pooledRate : pooledRate * sampleSize;
    const variance = countsUnits ? pooledRate * (1 - pooledRate) : pooledRate;
    const sigma = Math.sqrt(rateChart ? variance / sampleSize : variance * sampleSize);
    const band = sigmaMultiplier * sigma;
    const physicalMaximum = kind === "p" ? 1 : kind === "np" ? sampleSize : Infinity;
    const ucl = Math.min(physicalMaximum, centerline + band);
    const lcl = Math.max(0, centerline - band);
    if (!Number.isFinite(band) || !Number.isFinite(ucl)) throw new Error("invalid_attribute_chart");
    return {
      index,
      count,
      sampleSize,
      value,
      centerline,
      sigma,
      ucl,
      lcl,
      standardized: sigma > 0 ? (value - centerline) / sigma : 0,
    };
  });
  return {
    method: kind,
    pooledRate,
    points,
    constants: { sigmaMultiplier },
    conclusion: "unvalidated" as const,
  };
}
