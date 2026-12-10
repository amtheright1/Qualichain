import { openDatabaseSync } from "expo-sqlite";
import type { SqlDatabase, SqlValue } from "../offline/driver";

export const MOBILE_DATABASE_NAME = "qualichain-offline.db";

/**
 * Thin structural adapter over expo-sqlite so the tested offline repository
 * stays independent from the native module.
 */
export function openExpoDatabase(): SqlDatabase {
  const native = openDatabaseSync(MOBILE_DATABASE_NAME);
  return {
    execAsync: (source) => native.execAsync(source),
    runAsync: (source, ...params) => native.runAsync(source, ...params),
    getAllAsync: <T>(source: string, ...params: SqlValue[]) =>
      native.getAllAsync<T>(source, ...params),
    getFirstAsync: <T>(source: string, ...params: SqlValue[]) =>
      native.getFirstAsync<T>(source, ...params),
  };
}
