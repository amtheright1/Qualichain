import { expect, it } from "vitest";
import { calculateAttributeChart } from "./spc-attributes";

it("matches independent binomial and Poisson reference limits", () => {
  const p = calculateAttributeChart({
    kind: "p",
    subgroups: [
      { count: 10, sampleSize: 100 },
      { count: 30, sampleSize: 300 },
    ],
    sigmaMultiplier: 3,
  });
  expect(p.pooledRate).toBe(0.1);
  expect(p.points[0]?.ucl).toBeCloseTo(0.19, 12);
  expect(p.points[1]?.ucl).toBeCloseTo(0.151961524227, 11);

  const np = calculateAttributeChart({
    kind: "np",
    subgroups: [
      { count: 10, sampleSize: 100 },
      { count: 20, sampleSize: 100 },
    ],
    sigmaMultiplier: 3,
  });
  expect(np.points[1]?.centerline).toBe(15);
  expect(np.points[1]?.ucl).toBeCloseTo(25.7121426428, 9);

  const c = calculateAttributeChart({
    kind: "c",
    subgroups: [
      { count: 4, sampleSize: 10 },
      { count: 14, sampleSize: 10 },
    ],
    sigmaMultiplier: 3,
  });
  expect(c.points[0]).toMatchObject({ centerline: 9, lcl: 0, ucl: 18, sigma: 3 });

  const u = calculateAttributeChart({
    kind: "u",
    subgroups: [
      { count: 4, sampleSize: 10 },
      { count: 16, sampleSize: 30 },
    ],
    sigmaMultiplier: 3,
  });
  expect(u.pooledRate).toBe(0.5);
  expect(u.points[0]?.ucl).toBeCloseTo(1.17082039325, 10);
  expect(u.points[1]?.ucl).toBeCloseTo(0.88729833462, 10);
});

it("refuses incompatible subgroup sizes and handles degenerate observations", () => {
  const variable = [
    { count: 1, sampleSize: 10 },
    { count: 2, sampleSize: 20 },
  ];
  for (const kind of ["np", "c"] as const)
    expect(() =>
      calculateAttributeChart({ kind, subgroups: variable, sigmaMultiplier: 3 }),
    ).toThrow();
  expect(() =>
    calculateAttributeChart({
      kind: "p",
      subgroups: [
        { count: 11, sampleSize: 10 },
        { count: 2, sampleSize: 20 },
      ],
      sigmaMultiplier: 3,
    }),
  ).toThrow();
  expect(() => calculateAttributeChart({ kind: "p", subgroups: [], sigmaMultiplier: 3 })).toThrow();
  expect(
    calculateAttributeChart({
      kind: "p",
      subgroups: variable.map((row) => ({ ...row, count: 0 })),
      sigmaMultiplier: 3,
    }).points[0],
  ).toMatchObject({ sigma: 0, ucl: 0, lcl: 0, standardized: 0 });
});
