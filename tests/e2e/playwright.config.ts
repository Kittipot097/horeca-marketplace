import { defineConfig, devices } from "@playwright/test";

/** Runs against a stack that is already up: `pnpm stack:up`. */
export default defineConfig({
  testDir: "specs",
  forbidOnly: !!process.env["CI"],
  reporter: process.env["CI"] ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: process.env["BASE_URL"] ?? "http://localhost:4300", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone, dark", use: { ...devices["Pixel 7"], colorScheme: "dark" } },
  ],
});
