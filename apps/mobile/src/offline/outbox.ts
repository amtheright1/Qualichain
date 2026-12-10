import type { SqliteOfflineRepository } from "./repository";
import type { MeasurementPayload, OutboxRecord, SyncBatchResponse } from "./types";

export type SyncBatchRequest = {
  packageEtag?: string;
  deviceId?: string;
  mutations: Array<{
    clientMutationId: string;
    kind: "measurement";
    measurement: MeasurementPayload;
  }>;
};

export type SyncTransport = (batch: SyncBatchRequest) => Promise<SyncBatchResponse>;

export type FlushOptions = {
  packageEtag?: string;
  deviceId?: string;
  limit?: number;
};

export type FlushSummary = {
  pending: number;
  sent: number;
  synced: number;
  duplicate: number;
  conflict: number;
  rejected: number;
  failed: boolean;
};

function errorCode(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message.trim().slice(0, 200);
  return "network_error";
}

/**
 * Bounded exponential backoff for the next retry. This is a client UX policy,
 * not a quality rule; it never changes a stored measurement.
 */
export function retryDelayMs(attempts: number): number {
  const safe = Math.max(0, Math.floor(attempts));
  return Math.min(60_000, 1_000 * 2 ** safe);
}

function toRequestMutation(item: OutboxRecord) {
  return {
    clientMutationId: item.clientMutationId,
    kind: "measurement" as const,
    measurement: item.measurement,
  };
}

/**
 * Reads the durable outbox, sends one bounded batch and applies the server
 * outcome. A crash before the transport call leaves items pending; a crash
 * after it is safe because the server deduplicates on `clientMutationId`.
 */
export async function flushOutbox(
  repository: SqliteOfflineRepository,
  transport: SyncTransport,
  options: FlushOptions = {},
): Promise<FlushSummary> {
  const items = await repository.listPending(options.limit ?? 50);
  const summary: FlushSummary = {
    pending: 0,
    sent: 0,
    synced: 0,
    duplicate: 0,
    conflict: 0,
    rejected: 0,
    failed: false,
  };
  if (items.length === 0) return summary;

  let response: SyncBatchResponse;
  try {
    response = await transport({
      packageEtag: options.packageEtag ?? items[0]?.packageEtag ?? undefined,
      deviceId: options.deviceId ?? items[0]?.deviceId ?? undefined,
      mutations: items.map(toRequestMutation),
    });
  } catch (error) {
    for (const item of items) {
      await repository.recordFailure(item.clientMutationId, errorCode(error));
    }
    return { ...summary, pending: items.length, failed: true };
  }

  const byKey = new Map(response.results.map((result) => [result.clientMutationId, result]));
  for (const item of items) {
    const result = byKey.get(item.clientMutationId);
    if (!result) {
      // Never delete or overwrite silently: an absent outcome is a conflict.
      await repository.markConflict(item.clientMutationId, "missing_result");
      summary.conflict += 1;
      continue;
    }
    if (result.status === "synced" || result.status === "duplicate") {
      await repository.markSynced(item.clientMutationId, result.entityId ?? null);
      summary.synced += 1;
      if (result.status === "duplicate") summary.duplicate += 1;
    } else if (result.status === "conflict") {
      await repository.markConflict(item.clientMutationId, result.errorCode ?? "conflict");
      summary.conflict += 1;
    } else {
      await repository.markRejected(item.clientMutationId, result.errorCode ?? "rejected");
      summary.rejected += 1;
    }
  }
  summary.sent = items.length;
  return summary;
}
