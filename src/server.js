import { env } from "./config/env.js";
import app from "./app.js";
import { closePools } from "./db/pool.js";

const server = app.listen(env.port, () => {
  console.log(`Expense Tracker API listening on port ${env.port}`);
});

async function shutdown(signal) {
  console.log(`${signal} received, shutting down gracefully...`);
  server.close(async () => {
    await closePools();
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
