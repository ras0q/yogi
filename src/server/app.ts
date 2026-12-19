import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import * as v from "valibot";
import { auth } from "./routes/auth.ts";
import { diary } from "./routes/diary.ts";
import type { AppEnv } from "./session.ts";

const routes = new Hono<AppEnv>()
  .get("/health", (c) => c.json({ ok: true }))
  .route("/", auth)
  .route("/", diary);

export type AppType = typeof routes;

export const app = new Hono();
app.route("/", routes);
app.use("/*", serveStatic({ root: "./dist/client" }));
app.get("/*", serveStatic({ path: "./dist/client/index.html" }));
app.onError((error, c) => {
  if (v.isValiError(error) || error instanceof SyntaxError) {
    return c.json({ error: "invalid request" }, 400);
  }
  console.error(error);
  return c.json({ error: "internal error" }, 500);
});
