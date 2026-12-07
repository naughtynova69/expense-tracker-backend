import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writePool, closePools } from "./pool.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function migrate() {
  const schemaPath = path.join(__dirname, "schema.sql");
  const sql = await fs.readFile(schemaPath, "utf8");

  await writePool.query(sql);
  console.log("Database schema applied successfully.");
}

migrate()
  .catch((err) => {
    console.error("Migration failed:", err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePools();
  });
