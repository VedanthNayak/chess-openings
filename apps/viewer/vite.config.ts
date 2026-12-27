import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  // Relative, so the build works from any folder on any static host.
  base: "./",
  plugins: [react()],
  server: { port: 5174, strictPort: true },
  preview: { port: 4174 },
  build: { target: ["es2022", "safari16.4"] },
});
