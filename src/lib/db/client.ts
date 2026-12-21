import "server-only";
import { join } from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { seedDemo } from "@/lib/demo/seed";
import * as schema from "./schema";

export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

declare global {
  var __sololmnpDb: Promise<Database> | undefined;
}

export const MIGRATIONS_FOLDER = join(process.cwd(), "drizzle");

/** Sans DATABASE_URL, l'application tourne sur une base en mémoire pré-remplie (aperçu, local). */
export function isDemo(): boolean {
  return !process.env.DATABASE_URL;
}

async function connect(): Promise<Database> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const [{ Pool }, { drizzle }] = await Promise.all([import("@neondatabase/serverless"), import("drizzle-orm/neon-serverless")]);
    return drizzle({ client: new Pool({ connectionString: url }), schema }) as unknown as Database;
  }
  if (process.env.VERCEL_ENV === "production") {
    throw new Error("DATABASE_URL est obligatoire en production.");
  }
  return createDemoDatabase();
}

export async function createDemoDatabase(): Promise<Database> {
  const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
    import("@electric-sql/pglite"),
    import("drizzle-orm/pglite"),
    import("drizzle-orm/pglite/migrator"),
  ]);
  const db = drizzle({ client: new PGlite(), schema });
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  await seedDemo(db as unknown as Database);
  return db as unknown as Database;
}

export function getDb(): Promise<Database> {
  if (!globalThis.__sololmnpDb) {
    globalThis.__sololmnpDb = connect().catch((error: unknown) => {
      globalThis.__sololmnpDb = undefined;
      throw error;
    });
  }
  return globalThis.__sololmnpDb;
}
