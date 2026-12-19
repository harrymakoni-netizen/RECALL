import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
export default defineConfig(({ command, mode }) => ({
  root: mode === "test" ? "." : "static/recall",
  base: "./",
  plugins: [react()],
  resolve: { alias: { "@": resolve(__dirname, "src") } },
  server: {
    allowedHosts: [
      "a8a0aa324bac81919216209dcd02fe8a--3000--preview.chatgpt.site",
    ],
    fs: { allow: [__dirname] },
  },
  build: { assetsInlineLimit: 0, chunkSizeWarningLimit: 800 },
}));
