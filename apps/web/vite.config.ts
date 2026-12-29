import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Shows which version is online. The host sets RENDER_GIT_COMMIT.
process.env.VITE_COMMIT = process.env.RENDER_GIT_COMMIT ?? "local";

const proxyTo = (service: string, port: number) => ({
  target: `http://localhost:${port}`,
  rewrite: (path: string) => path.replace(`/api/${service}`, ""),
});

export default defineConfig({
  plugins: [react()],
  server: {
    port: 4300,
    strictPort: true,
    // Same paths as nginx.conf, so the browser code is identical in dev and in the container.
    proxy: { "/api/catalog": proxyTo("catalog", 4301), "/api/ordering": proxyTo("ordering", 4302) },
  },
  test: { environment: "jsdom" },
});
