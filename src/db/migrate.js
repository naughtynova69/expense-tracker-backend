import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writePool, closePools } from "./pool.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function splitSqlStatements(sql) {
  const withoutLineComments = sql
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n");

  return withoutLineComments
    .split(";")
    .map((stmt) => stmt.trim())
    .filter(Boolean);
}

async function migrate() {
  const schemaPath = path.join(__dirname, "schema.sql");
  const sql = await fs.readFile(schemaPath, "utf8");
  const statements = splitSqlStatements(sql);

  // Execute each statement outside an implicit multi-statement transaction
  // so CREATE INDEX CONCURRENTLY works without locking table writes.
  for (const statement of statements) {
    await writePool.query(statement);
  }
  console.log(`Database schema applied successfully (${statements.length} statements).`);
}

migrate()
  .catch((err) => {
    console.error("Migration failed:", err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePools();
  });
