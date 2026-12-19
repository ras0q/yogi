import { serve } from "@hono/node-server";
import { app } from "./app.ts";
import { migrate, waitForDb } from "./db.ts";
import { env } from "./env.ts";
import { ensureBootstrapInvite } from "./invites.ts";

await waitForDb();
await migrate();
await ensureBootstrapInvite();

serve({ fetch: app.fetch, port: env.port }, () => {
  console.log(`yogi listening on ${env.origin}`);
});
