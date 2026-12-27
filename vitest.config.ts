import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    // tests/authz needs a running local Supabase (vitest.authz.config.ts)
    exclude: ["node_modules/**", ".next/**", "tests/authz/**"],
  },
});
