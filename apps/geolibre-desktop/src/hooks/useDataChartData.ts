import { useEffect, useState } from "react";
import { queryDatasetChart } from "@geolibre/processing";
import type { ChartQuery, ChartQueryResult } from "@geolibre/processing";
import type { DataChartWidget } from "@geolibre/core";
import { resolveDsn } from "../lib/dataset-connections";

function widgetToQuery(widget: DataChartWidget): ChartQuery {
  return {
    connection: resolveDsn(widget.connectionId),
    schema: widget.schema,
    table: widget.table,
    dimension: widget.dimension,
    measure: widget.measure,
    aggregation: widget.aggregation,
    // Time-like series read best left-to-right; category charts by magnitude.
    order_by: widget.type === "line" || widget.type === "area" ? "dimension" : "measure",
  };
}

/**
 * Fetches a {@link DataChartWidget}'s aggregated rows from the sidecar and
 * re-fetches whenever the query-relevant fields change.
 */
export function useDataChartData(widget: DataChartWidget) {
  const [result, setResult] = useState<ChartQueryResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const key = JSON.stringify({
    c: widget.connectionId,
    s: widget.schema,
    t: widget.table,
    d: widget.dimension,
    m: widget.measure,
    a: widget.aggregation,
    ty: widget.type,
  });

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    queryDatasetChart(widgetToQuery(widget))
      .then((r) => {
        if (!cancelled) setResult(r);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { result, loading, error };
}
