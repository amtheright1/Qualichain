export function studyGrid(parts: string[], people: string[], repeats: number, values: string[]) {
  const valid = (labels: string[]) =>
    labels.length >= 2 &&
    labels.length <= 30 &&
    labels.every((s) => s.trim() && s.length <= 80) &&
    new Set(labels.map((s) => s.trim())).size === labels.length;
  if (
    !valid(parts) ||
    !valid(people) ||
    !Number.isInteger(repeats) ||
    repeats < 2 ||
    repeats > 10 ||
    values.length !== parts.length * people.length * repeats ||
    values.length > 1000 ||
    values.some((v) => !v.trim() || !Number.isFinite(Number(v)))
  )
    throw new Error("invalid_msa_study");
  let i = 0;
  return parts.flatMap((part) =>
    people.map((appraiser) => ({
      part: part.trim(),
      appraiser: appraiser.trim(),
      values: Array.from({ length: repeats }, () => Number(values[i++])),
    })),
  );
}
