import { Hono } from "hono";
import * as v from "valibot";
import { createDb, runWithDb } from "./db.ts";
import { auth } from "./routes/auth.ts";
import { diary } from "./routes/diary.ts";
import type { AppEnv } from "./session.ts";

const routes = new Hono<AppEnv>()
  .get("/health", (c) => c.json({ ok: true }))
  .route("/", auth)
  .route("/", diary);

export type AppType = typeof routes;

export const app = new Hono<AppEnv>();
app.use(async (c, next) => {
  await runWithDb(createDb(c.env.DB), () => next());
});
app.route("/", routes);
app.onError((error, c) => {
  if (v.isValiError(error) || error instanceof SyntaxError) {
    return c.json({ error: "invalid request" }, 400);
  }
  console.error(error);
  return c.json({ error: "internal error" }, 500);
});
