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
          const reactPackages = ["/node_modules/react/", "/node_modules/react-dom/", "/node_modules/react-router/", "/node_modules/react-router-dom/", "/node_modules/scheduler/"];
          const motionPackages = ["/node_modules/framer-motion/", "/node_modules/motion-dom/", "/node_modules/motion-utils/"];
          if (reactPackages.some(name => id.includes(name))) return "react-vendor";
          if (id.includes("/node_modules/@supabase/")) return "supabase-vendor";
          if (motionPackages.some(name => id.includes(name))) return "motion-vendor";
        }
      }
    }
  },
  server: { host: "0.0.0.0", port: 5173 }
}));
