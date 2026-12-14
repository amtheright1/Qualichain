import { z } from "zod";

export const spcImportInputSchema = z.object({
  characteristicId: z.uuid(),
  instrumentId: z.uuid(),
  kind: z.enum(["variable", "attribute"]),
});
const decimal = z
  .string()
  .regex(/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/)
  .transform(Number)
  .pipe(z.number().finite());
const common = z.object({
  id: z.string().trim().min(1).max(120),
  measuredAt: z.iso.datetime({ offset: true }),
  lot: z.string().trim().min(1).max(120),
});
export const spcImportMeasurementsSchema = common.extend({
  value: decimal,
  precision: decimal.pipe(z.number().positive()),
  unit: z.string().trim().min(1).max(24),
});
export const spcImportCountsSchema = common.extend({
  count: decimal.pipe(z.number().int().nonnegative()),
  sampleSize: decimal.pipe(z.number().int().positive()),
  countKind: z.enum(["nonconforming", "nonconformities"]),
});

const binSchema = z.object({
  lower: z.number(),
  upper: z.number(),
  count: z.number().int().nonnegative(),
});
export const spcCapabilityInputsSchema = z.object({
  measurementIds: z.array(z.uuid()).min(1).max(10000),
  lowerSpec: z.number().nullable(),
  upperSpec: z.number().nullable(),
  d2: z.number(),
});
export const spcCapabilityResultSchema = z.object({
  capability: z.object({
    sampleSize: z.number().int(),
    mean: z.number().nullable(),
    sigmaWithin: z.number().nullable(),
    sigmaOverall: z.number().nullable(),
    cp: z.number().nullable(),
    cpk: z.number().nullable(),
    pp: z.number().nullable(),
    ppk: z.number().nullable(),
  }),
  normality: z.object({ statistic: z.number().nullable(), pValue: z.number().nullable() }),
  histogram: z.array(binSchema).min(1).max(24).optional(),
});
