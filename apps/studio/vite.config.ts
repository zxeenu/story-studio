import react from "@vitejs/plugin-react";
import { defineConfig, type ProxyOptions } from "vite";

// In dev, the page has its own port and passes data requests on to the studio server.
const target = `http://127.0.0.1:${process.env.STUDIO_API_PORT ?? 4401}`;
const proxy: ProxyOptions = {
  target,
  changeOrigin: true,
  // The server only accepts its own address. Requests from any other site keep theirs and are refused.
  configure: (p) => {
    p.on("proxyReq", (out, req) => {
      if (req.headers.origin === `http://${req.headers.host}`) out.setHeader("origin", target);
    });
  },
};

export default defineConfig({
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1500 },
  server: {
    host: "127.0.0.1",
    proxy: { "/api": proxy, "/media": proxy },
    // Only code. Vite would hand out anything in the project, also the database, without asking for the password.
    fs: { strict: true, allow: [".", "../../packages", "../../node_modules"] },
  },
});
