// Minimal structural driver compatible with expo-sqlite's async API.
// Screens (increment 14) will pass `SQLite.openDatabaseSync('qualichain.db')`.
export type SqlValue = string | number | null;

export type SqlDatabase = {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, ...params: SqlValue[]): Promise<unknown>;
  getAllAsync<T>(source: string, ...params: SqlValue[]): Promise<T[]>;
  getFirstAsync<T>(source: string, ...params: SqlValue[]): Promise<T | null>;
};
