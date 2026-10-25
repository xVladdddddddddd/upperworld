import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 5173,
    // The game server runs separately on 8081; forward the socket to it so the
    // browser can always connect to "/ws" on whatever host served the page.
    proxy: {
      "/ws": { target: "ws://localhost:8081", ws: true },
    },
  },
});
