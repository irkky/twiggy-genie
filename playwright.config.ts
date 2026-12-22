import { defineConfig } from "@playwright/test";
export default defineConfig({
  testMatch: "**/*.e2e.ts",
  workers: 1,
  timeout: 55000,
  use: {
    actionTimeout: 15000,
    baseURL: process.env.BASE_URL || "http://localhost:3000",
    channel:
      process.env.BROWSER_CHANNEL ||
      (process.platform === "win32" ? "chrome" : undefined),
    viewport: { width: 1440, height: 960 },
    reducedMotion: "reduce",
  },
});
