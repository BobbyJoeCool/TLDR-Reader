import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    // `npm run server:dev` runs the API on :3000 with dev sign-in and PGlite.
    // Vite serves the archive itself from public/data.
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
});
