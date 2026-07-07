import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ChartQueryResult } from "@geolibre/processing";
import type { DataChartWidget } from "@geolibre/core";
import { CHART_PALETTE, paletteColor } from "../charts/chart-colors";

interface Props {
  widget: DataChartWidget;
  result: ChartQueryResult;
}

interface Point {
  dimension: string;
  measure: number;
}

function toPoints(result: ChartQueryResult): Point[] {
  return result.rows.map((row) => ({
    dimension: String(row.dimension ?? ""),
    measure: Number(row.measure ?? 0),
  }));
}

/**
 * Renders a {@link DataChartWidget}'s aggregated result with Recharts. This is
 * the sole importer of `recharts` so the library stays isolated in its own lazy
 * `charts` chunk (see vite.config.ts manualChunks).
 */
export function DataChartView({ widget, result }: Props) {
  const data = toPoints(result);
  const base = widget.style?.baseColor ?? CHART_PALETTE[0];
  const showLegend = widget.style?.showLegend ?? true;
  const showGrid = widget.style?.showGrid ?? true;

  if (data.length === 0) {
    return <div className="text-muted-foreground text-sm p-4">No data</div>;
  }

  return (
    <ResponsiveContainer width="100%" height="100%">
      {widget.type === "pie" ? (
        <PieChart>
          <Pie data={data} dataKey="measure" nameKey="dimension" outerRadius="80%" label>
            {data.map((_, i) => (
              <Cell key={i} fill={paletteColor(i)} />
            ))}
          </Pie>
          <Tooltip />
          {showLegend && <Legend />}
        </PieChart>
      ) : widget.type === "line" ? (
        <LineChart data={data}>
          {showGrid && <CartesianGrid strokeDasharray="3 3" />}
          <XAxis dataKey="dimension" />
          <YAxis />
          <Tooltip />
          {showLegend && <Legend />}
          <Line type="monotone" dataKey="measure" stroke={base} />
        </LineChart>
      ) : widget.type === "area" ? (
        <AreaChart data={data}>
          {showGrid && <CartesianGrid strokeDasharray="3 3" />}
          <XAxis dataKey="dimension" />
          <YAxis />
          <Tooltip />
          {showLegend && <Legend />}
          <Area type="monotone" dataKey="measure" stroke={base} fill={base} fillOpacity={0.3} />
        </AreaChart>
      ) : (
        <BarChart data={data}>
          {showGrid && <CartesianGrid strokeDasharray="3 3" />}
          <XAxis dataKey="dimension" />
          <YAxis />
          <Tooltip />
          {showLegend && <Legend />}
          <Bar dataKey="measure" fill={base} />
        </BarChart>
      )}
    </ResponsiveContainer>
  );
}
