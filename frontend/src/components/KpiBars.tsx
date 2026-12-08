import { useMemo } from "react";
import { barX, barY, defineChart } from "@tanstack/charts";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip as tooltipExtension } from "@tanstack/charts/tooltip";
import { Chart } from "@tanstack/charts/react";

export interface BarDatum {
  /** Category label (axis tick). */
  label: string;
  /** Numeric value (bar length). */
  value: number;
  /** Optional per-bar fill; falls back to `accent`. */
  color?: string;
}

const fillOf = (accent: string) => (d: BarDatum) => d.color ?? accent;

/** Horizontal bars (barX): values along x, categories down y. Good for long labels. */
function HBars({ data, accent, height, ariaLabel }: { data: BarDatum[]; accent: string; height: number; ariaLabel: string }) {
  const definition = useMemo(
    () =>
      defineChart({
        marks: [barX(data, { x: "value", y: "label", key: "label", fill: fillOf(accent), radius: 4 })],
        scales: {
          x: { scale: scaleLinear, nice: true, grid: true },
          y: { scale: () => scaleBand().padding(0.28) },
        },
        tooltip: tooltipExtension,
      }),
    [data, accent],
  );
  return <Chart definition={definition} height={height} ariaLabel={ariaLabel} className="w-full" />;
}

/** Vertical bars (barY): categories across x, values up y. Good for time series. */
function VBars({ data, accent, height, ariaLabel }: { data: BarDatum[]; accent: string; height: number; ariaLabel: string }) {
  const definition = useMemo(
    () =>
      defineChart({
        marks: [barY(data, { x: "label", y: "value", key: "label", fill: fillOf(accent), radius: 4 })],
        scales: {
          x: { scale: () => scaleBand().padding(0.2) },
          y: { scale: scaleLinear, nice: true, grid: true },
        },
        tooltip: tooltipExtension,
      }),
    [data, accent],
  );
  return <Chart definition={definition} height={height} ariaLabel={ariaLabel} className="w-full" />;
}

/**
 * A small, themed KPI bar chart built on TanStack Charts.
 *
 * Colors are explicit so the chart matches the SCOUT green accent; axes/grid
 * inherit `currentColor` and adapt to the dark theme automatically.
 */
export default function KpiBarChart({
  data,
  accent = "#2fcf7a",
  height = 200,
  horizontal = true,
  ariaLabel,
}: {
  data: BarDatum[];
  accent?: string;
  height?: number;
  horizontal?: boolean;
  ariaLabel: string;
}) {
  if (!data.length) return null;
  return horizontal ? (
    <HBars data={data} accent={accent} height={height} ariaLabel={ariaLabel} />
  ) : (
    <VBars data={data} accent={accent} height={height} ariaLabel={ariaLabel} />
  );
}
