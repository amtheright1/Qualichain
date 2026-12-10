import { DEMO_SIMULATED_SERVER_ID } from "../domain/outbox";
import type { SyncTransport } from "../offline/outbox";

/**
 * Local-only transport used by the "simulate server response" action.
 * It never performs a network call. The simulation intentionally produces
 * synced, conflict and rejected outcomes so every outbox state can be reviewed.
 */
export const demoTransport: SyncTransport = async ({ mutations }) => ({
  results: mutations.map((mutation, index) => {
    if (index % 5 === 4) {
      return {
        clientMutationId: mutation.clientMutationId,
        status: "rejected" as const,
        errorCode: "demo_simulation_rejected",
      };
    }
    if (index % 2 === 1) {
      return {
        clientMutationId: mutation.clientMutationId,
        status: "conflict" as const,
        errorCode: "demo_simulation_conflict",
      };
    }
    return {
      clientMutationId: mutation.clientMutationId,
      status: "synced" as const,
      entityId: DEMO_SIMULATED_SERVER_ID,
    };
  }),
});
