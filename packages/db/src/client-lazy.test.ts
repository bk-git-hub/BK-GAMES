import assert from "node:assert/strict";
import { test } from "node:test";

test("the client loads without DATABASE_URL and fails only on first use", async () => {
  // An empty value also keeps dotenv from filling it in from a local .env.
  process.env.DATABASE_URL = "";

  const client = await import("./client.js");

  assert.throws(() => client.db.select, /DATABASE_URL is required/);
  assert.throws(() => client.pool.totalCount, /DATABASE_URL is required/);
});
