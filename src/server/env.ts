import { env as bindings } from "cloudflare:workers";

function required(name: "ORIGIN" | "RP_ID" | "SESSION_SECRET"): string {
  const value = bindings[name];
  if (!value) throw new Error(`Missing env ${name}`);
  return value;
}

export const env = {
  get origin() {
    return required("ORIGIN");
  },
  get rpId() {
    return required("RP_ID");
  },
  get sessionSecret() {
    return required("SESSION_SECRET");
  },
  rpName: "yogi",
};
