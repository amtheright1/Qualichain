import { describe, expect, it } from "vitest";
import type { OutboxRecord, SyncStatus } from "../offline/types";
import {
  countStatuses,
  DEMO_SIMULATED_SERVER_ID,
  filterOutbox,
  isSimulated,
  OUTBOX_FILTERS,
} from "./outbox";

function record(id: string, status: SyncStatus, serverId: string | null = null): OutboxRecord {
  return {
    clientMutationId: id,
    kind: "measurement",
    measurement: { value: 10, unit: "mm", lot: "LOT-DEMO" },
    deviceId: "POSTE-DEMO-01",
    packageEtag: "demo-package-local-v1",
    status,
    attempts: status === "pending" ? 1 : 0,
    createdAt: "2026-12-10T09:00:00.000Z",
    updatedAt: "2026-12-10T09:00:00.000Z",
    lastError: null,
    serverId,
  };
}

describe("File de synchronisation — regroupements", () => {
  const records = [
    record("m-1", "pending"),
    record("m-2", "synced", DEMO_SIMULATED_SERVER_ID),
    record("m-3", "conflict"),
    record("m-4", "rejected"),
    record("m-5", "pending"),
  ];

  it("compte chaque statut sans perdre de ligne", () => {
    expect(countStatuses(records)).toEqual({
      pending: 2,
      synced: 1,
      conflict: 1,
      rejected: 1,
    });
  });

  it("filtre par statut et conserve toutes les lignes pour « all »", () => {
    expect(filterOutbox(records, "all")).toHaveLength(5);
    expect(filterOutbox(records, "pending").map((row) => row.clientMutationId)).toEqual([
      "m-1",
      "m-5",
    ]);
    expect(filterOutbox(records, "conflict")[0]?.clientMutationId).toBe("m-3");
    expect(OUTBOX_FILTERS).toEqual(["all", "pending", "synced", "conflict", "rejected"]);
  });

  it("identifie uniquement les lignes marquées par la simulation locale", () => {
    expect(isSimulated(records[1] as OutboxRecord)).toBe(true);
    expect(isSimulated(records[0] as OutboxRecord)).toBe(false);
  });
});
