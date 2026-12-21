import { defineConfig } from "@playwright/test";

const port = 3300;

export default defineConfig({
  testDir: "e2e",
  outputDir: "test-results",
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  reporter: "list",
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 1440, height: 900 },
    locale: "fr-FR",
    timezoneId: "Europe/Paris",
  },
  webServer: {
    // Build de production, sans indicateur de développement, sur la base démo en mémoire.
    command: `npm run build && npx next start -p ${port}`,
    url: `http://127.0.0.1:${port}/api/health`,
    reuseExistingServer: false,
    timeout: 300_000,
    env: { DATABASE_URL: "", DATABASE_URL_UNPOOLED: "", AUTH_EMAIL: "", AUTH_SECRET: "", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" },
  },
});
