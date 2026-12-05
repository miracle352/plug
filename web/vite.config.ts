import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In dev the API runs separately (npm start in the repo root, port 3000).
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": "http://localhost:3000" } },
  build: { target: "es2022", chunkSizeWarningLimit: 2500 },
});
