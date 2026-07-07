// Registry of Postgres connections for the Data Dashboard, persisted in
// localStorage (mirrors the existing Martin "Add Data → PostgreSQL" convention).
// The connection string may include a password, so it lives only in localStorage
// and is never written into the project file — chart widgets reference a
// connection `id` instead.

export interface PostgresConnection {
  id: string;
  label: string;
  connectionString: string;
}

/** Sentinel id meaning "use the server-configured connection" (web/Docker mode,
 *  via GEOLIBRE_DATASETS_PG_URL). Resolving it yields `undefined` so the caller
 *  sends no DSN and the sidecar uses its env. */
export const SERVER_CONNECTION_ID = "server";
const KEY = "geolibre.datasets.pgConnections";

export function readConnections(): PostgresConnection[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PostgresConnection[]) : [];
  } catch {
    return [];
  }
}

export function saveConnection(conn: PostgresConnection): void {
  const list = readConnections().filter((c) => c.id !== conn.id);
  list.push(conn);
  localStorage.setItem(KEY, JSON.stringify(list));
}

export function removeConnection(id: string): void {
  localStorage.setItem(
    KEY,
    JSON.stringify(readConnections().filter((c) => c.id !== id)),
  );
}

/** Resolve a connection id to a DSN. The server sentinel yields `undefined`
 *  so the caller omits `connection` and the sidecar uses GEOLIBRE_DATASETS_PG_URL. */
export function resolveDsn(id: string): string | undefined {
  if (id === SERVER_CONNECTION_ID) return undefined;
  return readConnections().find((c) => c.id === id)?.connectionString;
}
