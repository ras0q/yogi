import { AsyncLocalStorage } from "node:async_hooks";
import { drizzle } from "drizzle-orm/d1";

export type Db = ReturnType<typeof drizzle>;

const storage = new AsyncLocalStorage<Db>();

export function createDb(client: D1Database): Db {
  return drizzle(client);
}

export function runWithDb<T>(database: Db, fn: () => Promise<T>): Promise<T> {
  return storage.run(database, fn);
}

function currentDb(): Db {
  const database = storage.getStore();
  if (!database) throw new Error("Database is not available");
  return database;
}

export const db: Db = new Proxy({} as Db, {
  get(_target, prop) {
    const database = currentDb();
    const value = Reflect.get(database, prop, database);
    return typeof value === "function" ? value.bind(database) : value;
  },
});
