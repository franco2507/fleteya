
import { config } from "dotenv";
config({ path: ".env.local" });

import { defineConfig } from "drizzle-kit";
import { readFileSync } from "node:fs";

const connection = new URL(process.env.DATABASE_URL!);
const ca = readFileSync("./certs/prod-ca-2021.crt", "utf8");

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  dbCredentials: {
    host: connection.hostname,
    port: Number(connection.port),
    user: decodeURIComponent(connection.username),
    password: decodeURIComponent(connection.password),
    database: connection.pathname.slice(1),
    ssl: {
      ca,
      rejectUnauthorized: true,
    },
  },
});
