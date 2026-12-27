import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  plugins: [react()],
  clearScreen: false,
  server: { open: !!process.env.OPEN_STUDIO, port: 5173, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  preview: { port: 4173 },
  build: { target: ["es2022", "safari16.4"], chunkSizeWarningLimit: 800 },
});
