import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
const apiPort = Number(process.env.PORT ?? 5000);
export default defineConfig({
  cacheDir: process.env.WEB_PORT
    ? "node_modules/.vite-" + Number(process.env.WEB_PORT)
    : undefined,
  plugins: [react(), tailwindcss()],
  server: {
    strictPort: true,
    port: Number(process.env.WEB_PORT ?? 5173),
    proxy: {
      "/api": "http://localhost:" + apiPort,
      "/ws": { target: "ws://localhost:" + apiPort, ws: true },
    },
  },
});
