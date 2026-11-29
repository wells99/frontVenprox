import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  base: "./",
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: process.env.VENPROX_API_ORIGIN ?? "http://127.0.0.1:3333",
        changeOrigin: true,
        configure(proxy) {
          proxy.on("proxyReq", (outgoing, incoming) => {
            if (incoming.headers.origin === "http://127.0.0.1:5173")
              outgoing.setHeader(
                "origin",
                new URL(
                  process.env.VENPROX_API_ORIGIN ?? "http://127.0.0.1:3333",
                ).origin,
              );
          });
        },
      },
    },
  },
  plugins: [react()],
});
