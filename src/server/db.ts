import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres";
import { migrate as migrateDb } from "drizzle-orm/postgres/migrator";
import { env } from "./env.ts";

export const db = drizzle(env.databaseUrl);

export async function waitForDb(): Promise<void> {
  let lastError: unknown;
  for (let i = 0; i < 30; i++) {
    try {
      await db.execute(sql`select 1`);
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Database is not reachable");
}

export async function migrate(): Promise<void> {
  await migrateDb(db, {
    migrationsFolder: new URL("../../drizzle", import.meta.url).pathname,
  });
}

export async function closeDb(): Promise<void> {
  await db.$client.end();
}
