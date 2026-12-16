import { randomUUID } from "node:crypto";
import { createTestDatabase } from "@qualichain/db/test-utils";
import { expect, it, vi } from "vitest";
import {
  readAttachmentBytes,
  removeAttachmentBytes,
  saveAttachmentBytes,
} from "./attachment-storage";

const dbHandle = vi.hoisted(() => vi.fn());
vi.mock("@qualichain/db", () => ({ getDatabase: dbHandle }));
it("persists private bytes, isolates tenants and cleans up failed uploads", async () => {
  const { db, client } = await createTestDatabase();
  try {
    dbHandle.mockResolvedValue({ db });
    vi.stubEnv("QUALICHAIN_DB", "postgres");
    const tenant = randomUUID(),
      other = randomUUID(),
      id = randomUUID(),
      bytes = Buffer.from([255, 0, 33]);
    const { storageKey } = await saveAttachmentBytes(tenant, id, bytes);
    await expect(saveAttachmentBytes(tenant, id, bytes)).rejects.toThrow();
    await expect(readAttachmentBytes(other, storageKey)).rejects.toThrow();
    await removeAttachmentBytes(other, storageKey);
    expect(await readAttachmentBytes(tenant, storageKey)).toEqual(bytes);
    await removeAttachmentBytes(tenant, storageKey);
    await expect(readAttachmentBytes(tenant, storageKey)).rejects.toThrow();
  } finally {
    vi.unstubAllEnvs();
    await client.close();
  }
});
