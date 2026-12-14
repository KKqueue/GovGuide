import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { productFacts } from "./scripts/product-facts.mjs";

export default defineConfig({
  plugins: [react(), productFacts()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.js"],
    globals: true,
  },
  server: {
    port: 3000,
    proxy: {
      "/api": {
        target: "http://localhost:8080",
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ["react", "react-dom", "react-router-dom"],
        },
      },
    },
  },
});
