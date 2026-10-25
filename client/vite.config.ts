import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 5173,
    // The game server runs separately on 8081; forward the socket to it so the
    // browser can always connect to "/ws" on whatever host served the page.
    proxy: {
      "/ws": { target: "ws://localhost:8081", ws: true },
      // The map preview page reads the map from the game server.
      "/map.json": "http://localhost:8081",
      // The menu's server list shows the player count from here.
      "/health": "http://localhost:8081",
    },
  },
  build: {
    rollupOptions: {
      input: { main: "index.html", preview: "preview.html" },
    },
  },
});
