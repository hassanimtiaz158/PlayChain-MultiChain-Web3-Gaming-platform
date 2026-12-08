import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Generate works without a live database; migrate/deploy requires a real URL.
    url: process.env.DATABASE_URL ?? "",
  },
});
