import { describe, expect, it } from "vitest";
import {
  calculateAttributeAgreement,
  calculateBias,
  calculateLinearity,
  calculateStability,
  calculateVariableRr,
} from "./index";

describe("Independent reference values for MSA", () => {
  const observations = [
    { part: "A", appraiser: "1", values: [9, 11] },
    { part: "A", appraiser: "2", values: [11, 13] },
    { part: "B", appraiser: "1", values: [19, 21] },
    { part: "B", appraiser: "2", values: [21, 23] },
  ];

  it("matches the hand-calculated components of a balanced crossed study", () => {
    // Degrees of freedom: parts 1, appraisers 1, interaction 1, residual 4.
    // Corresponding sums of squares: 200, 8, 0, 8.
    const anova = calculateVariableRr({ method: "anova", observations, ndcFactor: 1.4 });
    expect(anova).toMatchObject({
      repeatabilityVariance: 2,
      reproducibilityVariance: 2,
      partVariance: 50,
      ndc: 4,
      conclusion: "unvalidated",
    });
    expect(anova.percentRr).toBeCloseTo(27.2165526976, 9);

    // The within-cell ranges are all 2, the appraiser range is 2 and the part range is 10.
    // Factors of 0.5 are synthetic inputs for this test.
    expect(
      calculateVariableRr({
        method: "average_range",
        observations,
        ndcFactor: 1.4,
        rangeConstants: { repeatability: 0.5, reproducibility: 0.5, partVariation: 0.5 },
      }),
    ).toMatchObject({ repeatabilityVariance: 1, reproducibilityVariance: 0.75, partVariance: 25 });
    expect(() =>
      calculateVariableRr({ method: "anova", observations: observations.slice(1), ndcFactor: 1.4 }),
    ).toThrow("invalid_balanced_rr_study");
  });

  it("matches a Cohen kappa of 0.6 for a 4-1-1-4 confusion matrix", () => {
    const trials = Array.from({ length: 10 }, (_, index) => ({
      part: String(index),
      appraiser: "1",
      trial: 1,
      reference: index < 5 ? "OK" : "KO",
      result: index < 4 || index === 5 ? "OK" : "KO",
    }));
    const result = calculateAttributeAgreement(trials);
    expect(result.agreement).toBe(0.8);
    expect(result.kappa).toBeCloseTo(0.6, 12);
    expect(result.confusion.map((row) => row.counts.map((cell) => cell.count))).toEqual([
      [4, 1],
      [1, 4],
    ]);
    expect(calculateAttributeAgreement(trials.slice(0, 4)).kappa).toBeNull();
  });

  it("matches the bias, fitted bias line and drift from exact synthetic examples", () => {
    const bias = calculateBias({ reference: 11, measurements: [10, 12, 14] });
    expect(bias).toMatchObject({ mean: 12, bias: 1, standardDeviation: 2 });
    expect(bias.tStatistic).toBeCloseTo(0.866025403784, 11);
    expect(calculateBias({ reference: 11, measurements: [12, 12] }).tStatistic).toBeNull();

    const linearity = calculateLinearity({
      references: [
        { reference: 10, measurements: [10, 12] },
        { reference: 20, measurements: [22, 24] },
        { reference: 30, measurements: [34, 36] },
      ],
    });
    expect(linearity.slope).toBeCloseTo(0.2, 12);
    expect(linearity.intercept).toBeCloseTo(-1, 12);
    expect(linearity.rSquared).toBe(1);

    const stability = calculateStability({
      series: [
        { at: "2026-01-05", measurements: [8, 10] },
        { at: "2026-01-01", measurements: [4, 6] },
        { at: "2026-01-03", measurements: [6, 8] },
      ],
    });
    expect(stability.points.map((row) => row.mean)).toEqual([5, 7, 9]);
    expect(stability).toMatchObject({
      intercept: 5,
      slope: 1,
      rSquared: 1,
      conclusion: "unvalidated",
    });
  });
});
