import { createInvite } from "../src/server/invites.ts";
import { closeDb, migrate } from "../src/server/db.ts";

const labelFlag = process.argv.indexOf("--label");
const label = labelFlag >= 0 ? process.argv[labelFlag + 1] : undefined;

await migrate();
const invite = await createInvite(label);
console.log(invite.token);
await closeDb();
