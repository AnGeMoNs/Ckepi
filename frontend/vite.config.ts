import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Locally both backends of the production failover (/api primary, /api-alt standby) are the
// same uvicorn on :8001. "/api-alt" must come first: proxy keys are prefixes matched in order.
const localApiProxy = {
  "/api-alt": {
    target: "http://127.0.0.1:8001",
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api-alt\//, "/api/"),
  },
  "/api": {
    target: "http://127.0.0.1:8001",
    changeOrigin: true,
  },
};

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    exclude: ["maplibre-gl"],
  },
  build: {
    target: "es2020",
    chunkSizeWarningLimit: 1100,
    rollupOptions: {
      // Two pages: the app, and the custom 404 the host serves for unknown paths.
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        notFound: fileURLToPath(new URL("./404.html", import.meta.url)),
      },
      output: {
        manualChunks: {
          "react-vendor": ["react", "react-dom"],
          icons: ["lucide-react"],
          "maplibre-vendor": ["maplibre-gl"],
          "three-vendor": ["three"],
          "i18n-vendor": ["i18next", "react-i18next"],
        },
      },
    },
  },
  esbuild: {
    legalComments: "none",
  },
  server: {
    port: 5173,
    proxy: localApiProxy,
  },
  preview: {
    port: 4173,
    proxy: localApiProxy,
  },
});
