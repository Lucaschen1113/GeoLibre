import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAppStore } from "@geolibre/core";
import type { DataChartWidget } from "@geolibre/core";
import { Button } from "@geolibre/ui";
import { DataChartCard } from "./DataChartCard";
import { DataChartEditorDialog } from "./DataChartEditorDialog";
import { PostgresConnectionDialog } from "./PostgresConnectionDialog";

export function DataDashboardPanel() {
  const { t } = useTranslation();
  const dataCharts = useAppStore((s) => s.dataCharts);
  const addDataChart = useAppStore((s) => s.addDataChart);
  const updateDataChart = useAppStore((s) => s.updateDataChart);
  const removeDataChart = useAppStore((s) => s.removeDataChart);
  const setOpen = useAppStore((s) => s.setDataDashboardOpen);

  const [editing, setEditing] = useState<DataChartWidget | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [connOpen, setConnOpen] = useState(false);

  const save = (widget: DataChartWidget) => {
    if (dataCharts.some((w) => w.id === widget.id)) updateDataChart(widget.id, widget);
    else addDataChart(widget);
  };

  return (
    <div className="flex flex-col border-t bg-background" style={{ height: 320 }}>
      <div className="flex items-center justify-between px-3 py-2 border-b">
        <span className="text-sm font-medium">{t("dataDashboard.title")}</span>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setConnOpen(true)}>
            {t("dataDashboard.manageConnections")}
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setEditing(null);
              setEditorOpen(true);
            }}
          >
            {t("dataDashboard.addChart")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
            {t("common.close")}
          </Button>
        </div>
      </div>
      <div
        className="flex-1 min-h-0 overflow-auto p-3 grid gap-3"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}
      >
        {dataCharts.length === 0 && (
          <div className="text-muted-foreground text-sm">{t("dataDashboard.empty")}</div>
        )}
        {dataCharts.map((w) => (
          <DataChartCard
            key={w.id}
            widget={w}
            onEdit={(widget) => {
              setEditing(widget);
              setEditorOpen(true);
            }}
            onRemove={removeDataChart}
          />
        ))}
      </div>
      <DataChartEditorDialog
        open={editorOpen}
        initial={editing}
        onSave={save}
        onClose={() => setEditorOpen(false)}
      />
      <PostgresConnectionDialog open={connOpen} onClose={() => setConnOpen(false)} />
    </div>
  );
}
