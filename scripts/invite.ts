import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

const cfBin = fileURLToPath(new URL("../node_modules/.bin/cf", import.meta.url));
const databaseId = process.env.CLOUDFLARE_D1_ID ?? "3f1c0a6e-8b24-4d91-9c5a-7e2f1b0d4a68";
const remote = process.argv.includes("--remote");
const localFlag = remote ? [] : ["--local"];

const labelFlag = process.argv.indexOf("--label");
const label = labelFlag >= 0 ? process.argv[labelFlag + 1] : undefined;

function cf(args: string[]): string {
  const result = spawnSync(cfBin, args, { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || `cf ${args.join(" ")} failed`);
  }
  return result.stdout;
}

cf([
  "d1",
  "migrations",
  "apply",
  databaseId,
  ...localFlag,
  "--dir",
  "drizzle",
  "--pattern",
  "drizzle/*/migration.sql",
]);

const token = randomBytes(24).toString("base64url");
const tokenHash = createHash("sha256").update(token).digest("hex");
const expiresAt = Date.now() + 7 * 24 * 60 * 60 * 1000;
const createdAt = Date.now();
const labelSql = label === undefined ? "NULL" : `'${label.replaceAll("'", "''")}'`;

cf([
  "d1",
  "raw",
  databaseId,
  ...localFlag,
  "--sql",
  `INSERT INTO invite_tokens (token_hash, label, expires_at, created_at) VALUES ('${tokenHash}', ${labelSql}, ${expiresAt}, ${createdAt})`,
]);

console.log(token);
