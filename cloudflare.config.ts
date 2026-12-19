import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/server/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "yogi",
    entrypoint,
    compatibilityDate: "2026-12-19",
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/auth/*", "/key-wraps", "/entries", "/health"],
    },
    env: {
      DB: bindings.d1({
        id: process.env.CLOUDFLARE_D1_ID ?? "3f1c0a6e-8b24-4d91-9c5a-7e2f1b0d4a68",
        name: "yogi",
      }),
      ORIGIN: bindings.secret(),
      RP_ID: bindings.secret(),
      SESSION_SECRET: bindings.secret(),
    },
  },
});
