import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
// Forge builds write to static/recall/dist (the manifest resource path).
// Local builds write to static/recall/dist-local so a browser-storage
// simulation can never be deployed by accident.
export default defineConfig(({ mode }) => ({
  root: mode === "test" ? "." : "static/recall",
  base: "./",
  plugins: [react()],
  resolve: { alias: { "@": resolve(__dirname, "src") } },
  server: { fs: { allow: [__dirname] } },
  build: {
    outDir: mode === "forge" ? "dist" : "dist-local",
    emptyOutDir: true,
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 800,
  },
}));
