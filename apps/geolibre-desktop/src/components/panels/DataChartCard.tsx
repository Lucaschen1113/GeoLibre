import { useTranslation } from "react-i18next";
import { Button } from "@geolibre/ui";
import type { DataChartWidget } from "@geolibre/core";
import { useDataChartData } from "../../hooks/useDataChartData";
import { DataChartView } from "./data-charts/DataChartView";

interface Props {
  widget: DataChartWidget;
  onEdit: (widget: DataChartWidget) => void;
  onRemove: (id: string) => void;
}

export function DataChartCard({ widget, onEdit, onRemove }: Props) {
  const { t } = useTranslation();
  const { result, loading, error } = useDataChartData(widget);
  return (
    <div className="flex flex-col rounded-md border bg-card h-64">
      <div className="flex items-center justify-between px-3 py-2 border-b">
        <span className="text-sm font-medium truncate">{widget.title || widget.table}</span>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => onEdit(widget)}>
            {t("dataDashboard.edit")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onRemove(widget.id)}>
            {t("dataDashboard.remove")}
          </Button>
        </div>
      </div>
      <div className="flex-1 min-h-0 p-2">
        {loading && (
          <div className="text-muted-foreground text-sm p-4">{t("dataDashboard.loading")}</div>
        )}
        {error && <div className="text-destructive text-sm p-4">{error}</div>}
        {result && !loading && !error && <DataChartView widget={widget} result={result} />}
      </div>
    </div>
  );
}
