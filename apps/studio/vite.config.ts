import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";

const repo = path.resolve(import.meta.dirname, "../..");

/** Saves studies into Openings/ from any browser, and refreshes the store after each save. */
const saveToOpenings: Plugin = {
  name: "save-to-openings",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use(async (request, response, next) => {
      if (!request.url?.startsWith("/__openings")) return next();
      try {
        const { openingsApi } = await server.ssrLoadModule(path.join(repo, "scripts/openings-api.ts"));
        const { syncOpenings } = await server.ssrLoadModule(path.join(repo, "scripts/sync.ts"));
        const root = path.join(repo, "Openings");
        const targets = ["studio", "store"].map((app) => path.join(repo, "apps", app, "public"));
        handler ??= openingsApi(root, () => syncOpenings(root, targets));
        await handler!(request, response);
      } catch (error) {
        next(error);
      }
    });
  },
};
let handler: ((request: unknown, response: unknown) => Promise<void>) | undefined;

export default defineConfig({
  base: "./",
  plugins: [react(), saveToOpenings],
  clearScreen: false,
  server: { open: !!process.env.OPEN_STUDIO, port: 5173, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  preview: { port: 4173 },
  build: { target: ["es2022", "safari16.4"], chunkSizeWarningLimit: 800 },
});
