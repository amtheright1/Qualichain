// Offline data contracts shared by the Expo app and the (future) screens.
// DÉMO — non normatif : aucun seuil, libellé ou version validée n'est embarqué.
export type SyncStatus = "pending" | "synced" | "conflict" | "rejected";

export type SyncMutationKind = "measurement";

export type MeasurementPayload = Record<string, unknown>;

export type OutboxMutation = {
  clientMutationId: string;
  kind: SyncMutationKind;
  measurement: MeasurementPayload;
  deviceId?: string;
  packageEtag?: string;
  createdAt?: string;
};

export type OutboxRecord = {
  clientMutationId: string;
  kind: SyncMutationKind;
  measurement: MeasurementPayload;
  deviceId: string | null;
  packageEtag: string | null;
  status: SyncStatus;
  attempts: number;
  createdAt: string;
  updatedAt: string;
  lastError: string | null;
  serverId: string | null;
};

export type WorkPackageRecord = {
  etag: string;
  version: number;
  payload: Record<string, unknown>;
  fetchedAt: string;
};

export type RemoteSyncResult = {
  clientMutationId: string;
  status: "synced" | "duplicate" | "conflict" | "rejected";
  entityId?: string;
  errorCode?: string;
};

export type SyncBatchResponse = {
  results: RemoteSyncResult[];
};
