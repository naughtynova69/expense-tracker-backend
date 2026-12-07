import pg from "pg";
import { env } from "../config/env.js";

const { Pool } = pg;

function createPool(connectionString) {
  return new Pool({
    connectionString,
    ssl: env.databaseSsl ? { rejectUnauthorized: false } : false,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
}

// Primary read/write pool
export const writePool = createPool(env.databaseUrl);

// Optional separate read pool (defaults to primary when READ_DATABASE_URL is not configured)
export const readPool = env.readDatabaseUrl
  ? createPool(env.readDatabaseUrl)
  : writePool;

writePool.on("error", (err) => {
  console.error("Unexpected PostgreSQL writePool error:", err.message);
});

if (readPool !== writePool) {
  readPool.on("error", (err) => {
    console.error("Unexpected PostgreSQL readPool error:", err.message);
  });
}

export function query(sql, params = [], { readonly = false } = {}) {
  const targetPool = readonly ? readPool : writePool;
  return targetPool.query(sql, params);
}

export async function closePools() {
  await writePool.end();
  if (readPool !== writePool) {
    await readPool.end();
  }
}
