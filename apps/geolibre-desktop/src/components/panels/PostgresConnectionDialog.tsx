import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@geolibre/ui";
import { fetchDatasetStatus, listPostgresTables } from "@geolibre/processing";
import { readConnections, saveConnection, removeConnection } from "../../lib/dataset-connections";
import type { PostgresConnection } from "../../lib/dataset-connections";

interface Props {
  open: boolean;
  onClose: () => void;
  onChange?: () => void;
}

export function PostgresConnectionDialog({ open, onClose, onChange }: Props) {
  const { t } = useTranslation();
  const [connections, setConnections] = useState<PostgresConnection[]>([]);
  const [serverConfigured, setServerConfigured] = useState(false);
  const [label, setLabel] = useState("");
  const [connectionString, setConnectionString] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = () => setConnections(readConnections());
  useEffect(() => {
    if (!open) return;
    refresh();
    fetchDatasetStatus()
      .then((s) => setServerConfigured(Boolean(s.server_configured)))
      .catch(() => undefined);
  }, [open]);

  const add = async () => {
    if (!label.trim() || !connectionString.trim()) return;
    setBusy(true);
    setStatus(null);
    try {
      // Test the DSN by listing tables before saving.
      await listPostgresTables(connectionString.trim());
      saveConnection({
        id: crypto.randomUUID(),
        label: label.trim(),
        connectionString: connectionString.trim(),
      });
      setLabel("");
      setConnectionString("");
      refresh();
      onChange?.();
      setStatus(t("dataDashboard.connectionOk"));
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = (id: string) => {
    removeConnection(id);
    refresh();
    onChange?.();
  };

  return (
    <Dialog open={open} onOpenChange={(o: boolean) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dataDashboard.manageConnections")}</DialogTitle>
        </DialogHeader>
        {serverConfigured && (
          <div className="text-muted-foreground text-sm">
            {t("dataDashboard.serverConfiguredNote")}
          </div>
        )}
        <div className="grid gap-2">
          <Label>{t("dataDashboard.connectionLabel")}</Label>
          <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Factory DB" />
          <Label>{t("dataDashboard.connectionString")}</Label>
          <Input
            type="password"
            value={connectionString}
            onChange={(e) => setConnectionString(e.target.value)}
            placeholder="postgresql://user:pass@host:5432/db"
          />
          <Button onClick={add} disabled={busy || !label.trim() || !connectionString.trim()}>
            {t("dataDashboard.testAndSave")}
          </Button>
          {status && <div className="text-sm">{status}</div>}
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("dataDashboard.connectionLabel")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {connections.map((c) => (
              <TableRow key={c.id}>
                <TableCell>{c.label}</TableCell>
                <TableCell>
                  <Button size="sm" variant="ghost" onClick={() => remove(c.id)}>
                    {t("dataDashboard.remove")}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </DialogContent>
    </Dialog>
  );
}
