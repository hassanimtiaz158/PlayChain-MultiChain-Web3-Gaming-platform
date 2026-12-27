import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    exclude: [
      "dist/**",
      "node_modules/**",
      ...(process.env.RUN_DATABASE_TESTS === "true"
        ? []
        : ["src/database/database.integration.test.ts"]),
    ],
  },
});
