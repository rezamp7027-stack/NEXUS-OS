import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ command }) => ({
  base: command === "build" ? "/NEXUS-OS/" : "/",
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (/\\/(react|react-dom|react-router|react-router-dom|scheduler)\\//.test(id)) return "react-vendor";
          if (id.includes("/node_modules/@supabase/")) return "supabase-vendor";
          if (/\\/(framer-motion|motion-dom|motion-utils)\\//.test(id)) return "motion-vendor";
        }
      }
    }
  },
  server: { host: "0.0.0.0", port: 5173 }
}));
