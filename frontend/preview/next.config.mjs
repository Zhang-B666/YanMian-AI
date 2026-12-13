import { resolve } from "node:path";
export default {
  poweredByHeader: false,
  turbopack: { root: resolve(import.meta.dirname, "..") },
  experimental: { cpus: 2 },
  async rewrites() {
    return ["health", "voice/speak", "voice/transcribe"].map((path) => ({
      source: "/api/" + path,
      destination: "http://127.0.0.1:8000/api/" + path,
    }));
  },
};
