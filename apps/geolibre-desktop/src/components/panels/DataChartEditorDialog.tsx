import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Button,
  ColorField,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
} from "@geolibre/ui";
import { fetchDatasetStatus, listPostgresTables, fetchTableSchema } from "@geolibre/processing";
import type { PostgresTableRef, TableSchema } from "@geolibre/processing";
import type { DataChartWidget, DataChartType, DataChartAggregation } from "@geolibre/core";
import { readConnections, resolveDsn, SERVER_CONNECTION_ID } from "../../lib/dataset-connections";

interface Props {
  open: boolean;
  initial?: DataChartWidget | null;
  onSave: (widget: DataChartWidget) => void;
  onClose: () => void;
}

const TYPES: DataChartType[] = ["bar", "line", "area", "pie"];
const AGGS: DataChartAggregation[] = ["count", "sum", "avg", "min", "max"];

export function DataChartEditorDialog({ open, initial, onSave, onClose }: Props) {
  const { t } = useTranslation();
  const [serverConfigured, setServerConfigured] = useState(false);
  const [connectionId, setConnectionId] = useState(initial?.connectionId ?? "");
  const [tables, setTables] = useState<PostgresTableRef[]>([]);
  const [tableKey, setTableKey] = useState(initial ? `${initial.schema}.${initial.table}` : "");
  const [schema, setSchema] = useState<TableSchema | null>(null);
  const [type, setType] = useState<DataChartType>(initial?.type ?? "bar");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [dimension, setDimension] = useState(initial?.dimension ?? "");
  const [measure, setMeasure] = useState(initial?.measure ?? "");
  const [aggregation, setAggregation] = useState<DataChartAggregation>(
    initial?.aggregation ?? "count",
  );
  const [baseColor, setBaseColor] = useState(initial?.style?.baseColor ?? "#2563eb");

  const connections = useMemo(() => readConnections(), [open]);

  useEffect(() => {
    if (!open) return;
    fetchDatasetStatus()
      .then((s) => {
        setServerConfigured(Boolean(s.server_configured));
        if (s.server_configured && !connectionId) setConnectionId(SERVER_CONNECTION_ID);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!connectionId) {
      setTables([]);
      return;
    }
    listPostgresTables(resolveDsn(connectionId))
      .then(setTables)
      .catch(() => setTables([]));
  }, [connectionId]);

  useEffect(() => {
    if (!connectionId || !tableKey) {
      setSchema(null);
      return;
    }
    const [sc, tb] = tableKey.split(".");
    fetchTableSchema(sc, tb, resolveDsn(connectionId))
      .then(setSchema)
      .catch(() => setSchema(null));
  }, [connectionId, tableKey]);

  const numericCols = useMemo(
    () =>
      Object.entries(schema?.stats ?? {})
        .filter(([, s]) => s.kind === "numeric")
        .map(([n]) => n),
    [schema],
  );
  const allCols = useMemo(() => (schema?.columns ?? []).map((c) => c.name), [schema]);

  const save = () => {
    if (!connectionId || !tableKey) return;
    const [sc, tb] = tableKey.split(".");
    onSave({
      id: initial?.id ?? crypto.randomUUID(),
      connectionId,
      schema: sc,
      table: tb,
      type,
      aggregation,
      title: title || undefined,
      dimension: dimension || undefined,
      measure: aggregation === "count" ? undefined : measure || undefined,
      style: { baseColor },
    });
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o: boolean) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dataDashboard.editorTitle")}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div>
            <Label>{t("dataDashboard.connection")}</Label>
            <Select value={connectionId} onChange={(e) => setConnectionId(e.target.value)}>
              <option value="">—</option>
              {serverConfigured && (
                <option value={SERVER_CONNECTION_ID}>{t("dataDashboard.serverConnection")}</option>
              )}
              {connections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>{t("dataDashboard.table")}</Label>
            <Select value={tableKey} onChange={(e) => setTableKey(e.target.value)}>
              <option value="">—</option>
              {tables.map((tb) => (
                <option key={`${tb.schema}.${tb.table}`} value={`${tb.schema}.${tb.table}`}>
                  {tb.schema}.{tb.table}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>{t("dataDashboard.chartType")}</Label>
            <Select value={type} onChange={(e) => setType(e.target.value as DataChartType)}>
              {TYPES.map((ty) => (
                <option key={ty} value={ty}>
                  {ty}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>{t("dataDashboard.dimension")}</Label>
            <Select value={dimension} onChange={(e) => setDimension(e.target.value)}>
              <option value="">—</option>
              {allCols.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>{t("dataDashboard.aggregation")}</Label>
            <Select
              value={aggregation}
              onChange={(e) => setAggregation(e.target.value as DataChartAggregation)}
            >
              {AGGS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </Select>
          </div>
          {aggregation !== "count" && (
            <div>
              <Label>{t("dataDashboard.measure")}</Label>
              <Select value={measure} onChange={(e) => setMeasure(e.target.value)}>
                <option value="">—</option>
                {numericCols.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div>
            <Label>{t("dataDashboard.titleField")}</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <Label>{t("dataDashboard.color")}</Label>
            <ColorField value={baseColor} onChange={setBaseColor} />
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-2">
          <Button variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button onClick={save} disabled={!connectionId || !tableKey}>
            {t("common.save")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
