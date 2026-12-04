import { config } from "dotenv";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

import * as schema from "./schema.js";

const packageSrcDir = dirname(fileURLToPath(import.meta.url));

config({ path: resolve(packageSrcDir, "../../../.env"), quiet: true });
config({ path: resolve(packageSrcDir, "../.env"), quiet: true });

const { Pool } = pg;

type DatabaseClient = {
  pool: pg.Pool;
  db: Database;
};

let databaseClient: DatabaseClient | undefined;

// The pool and the drizzle database are created on first use, so code that
// only imports this module, such as a build collecting route modules, runs
// without DATABASE_URL.
function getDatabaseClient(): DatabaseClient {
  if (!databaseClient) {
    const connectionString = process.env.DATABASE_URL;

    if (!connectionString) {
      throw new Error(
        "DATABASE_URL is required to initialize the database client.",
      );
    }

    const pool = createPool(connectionString);

    databaseClient = { pool, db: createDatabase(pool) };
  }

  return databaseClient;
}

function createPool(connectionString: string) {
  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
    // pg's default of 0 leaves the OS idle time (about two hours on Linux)
    // before the first probe, so a dead peer would go unnoticed.
    keepAliveInitialDelayMillis: 10_000,
  });

  // Without this listener pg-pool re-emits idle client failures as an
  // unhandled 'error' event, which terminates the process.
  pool.on("error", (error) => {
    console.error("[db] idle client error", error);
  });

  // pg-pool only listens for errors while a client is idle. If the connection
  // drops while a client is checked out, the client emits 'error' with no
  // listener and the throw terminates the process. With a listener the
  // pending query rejects instead, and pg-pool discards the client when it is
  // released.
  pool.on("connect", (client) => {
    client.on("error", (error) => {
      console.error("[db] client error", error);
    });
  });

  return pool;
}

function createDatabase(pool: pg.Pool) {
  const database = drizzle(pool, { schema });
  const clientDatabases = new WeakMap<
    pg.PoolClient,
    NodePgDatabase<typeof schema>
  >();

  function getClientDatabase(client: pg.PoolClient) {
    let clientDatabase = clientDatabases.get(client);

    if (!clientDatabase) {
      clientDatabase = drizzle(client, { schema });
      clientDatabases.set(client, clientDatabase);
    }

    return clientDatabase;
  }

  // drizzle's pool transaction runs BEGIN before its try/finally, so a BEGIN
  // that fails on a dropped connection never releases its client. Each
  // failure then holds a pool slot for good until every query times out
  // waiting for a connection. Checking the client out here guarantees it is
  // released.
  const transaction: typeof database.transaction = async (
    run,
    transactionConfig,
  ) => {
    const client = await pool.connect();

    try {
      return await getClientDatabase(client).transaction(
        run,
        transactionConfig,
      );
    } finally {
      client.release();
    }
  };

  return Object.assign(database, { transaction });
}

// Stands in for the object `resolve` returns and creates it on the first use.
// Methods are bound to that object, so they keep their `this`.
function createLazyClient<T extends object>(resolve: () => T): T {
  return new Proxy({} as T, {
    get(_target, property) {
      const target = resolve();
      const value: unknown = Reflect.get(target, property, target);

      return typeof value === "function" ? value.bind(target) : value;
    },
    set(_target, property, value) {
      return Reflect.set(resolve(), property, value);
    },
    has(_target, property) {
      return Reflect.has(resolve(), property);
    },
    getPrototypeOf() {
      return Reflect.getPrototypeOf(resolve());
    },
  });
}

export type Database = ReturnType<typeof createDatabase>;

export const pool: pg.Pool = createLazyClient(() => getDatabaseClient().pool);
export const db: Database = createLazyClient(() => getDatabaseClient().db);
