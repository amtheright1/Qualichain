import type { OutboxRecord, SyncStatus } from "../offline/types";

export const OUTBOX_FILTERS = ["all", "pending", "synced", "conflict", "rejected"] as const;
export type OutboxFilter = (typeof OUTBOX_FILTERS)[number];

export type StatusCounts = Record<SyncStatus, number>;

export function countStatuses(records: readonly OutboxRecord[]): StatusCounts {
  const counts: StatusCounts = { pending: 0, synced: 0, conflict: 0, rejected: 0 };
  for (const record of records) counts[record.status] += 1;
  return counts;
}

export function filterOutbox(
  records: readonly OutboxRecord[],
  filter: OutboxFilter,
): OutboxRecord[] {
  if (filter === "all") return [...records];
  return records.filter((record) => record.status === filter);
}

/** Rows marked by the local demo transport, never by the real server contract. */
export const DEMO_SIMULATED_SERVER_ID = "DEMO-SIMULATED";

export function isSimulated(record: OutboxRecord): boolean {
  return record.serverId === DEMO_SIMULATED_SERVER_ID;
}
