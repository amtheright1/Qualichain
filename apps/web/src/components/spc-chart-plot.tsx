export type SpcPlotPoint = { value: number; centerline: number; ucl: number; lcl: number };

export function SpcChartPlot({ points, label }: { points: SpcPlotPoint[]; label: string }) {
  if (points.length < 2) return null;
  const values = points.flatMap(({ value, centerline, ucl, lcl }) => [value, centerline, ucl, lcl]);
  const unit = Math.max(1, ...values.map(Math.abs));
  const scaled = values.map((value) => value / unit);
  const min = Math.min(...scaled);
  const span = Math.max(...scaled) - min;
  const width = 720;
  const height = 172;
  const padding = 14;
  const x = (index: number) => padding + (index * (width - 2 * padding)) / (points.length - 1);
  const y = (value: number) =>
    span ? height - padding - ((value / unit - min) * (height - 2 * padding)) / span : height / 2;
  const pointsFor = (field: keyof SpcPlotPoint) =>
    points.map((point, index) => `${x(index)},${y(point[field])}`).join(" ");
  return (
    <svg role="img" viewBox={`0 0 ${width} ${height}`} width="100%" style={{ maxHeight: "16rem" }}>
      <title>{label}</title>
      <rect width={width} height={height} rx={9} fill="#f1f5f9" />
      <polyline points={pointsFor("ucl")} fill="none" stroke="#a34113" strokeDasharray="5 4" />
      <polyline points={pointsFor("lcl")} fill="none" stroke="#a34113" strokeDasharray="5 4" />
      <polyline points={pointsFor("centerline")} fill="none" stroke="#64748b" />
      <polyline points={pointsFor("value")} fill="none" stroke="#0f766e" strokeWidth={2} />
      {points.map((point, index) => (
        <circle
          key={x(index)}
          cx={x(index)}
          cy={y(point.value)}
          r={2.5}
          fill={point.value > point.ucl || point.value < point.lcl ? "#a34113" : "#0f766e"}
        />
      ))}
    </svg>
  );
}
