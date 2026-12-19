import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/browser";
import { hc, type InferRequestType, type InferResponseType } from "hono/client";
import type { AppType } from "../server/app.ts";

export const client = hc<AppType>(location.origin, {
  init: { credentials: "same-origin" },
});

export type User = InferResponseType<typeof client.auth.me.$get, 200>;
export type KeyWrap = InferResponseType<(typeof client)["key-wraps"]["$get"], 200>["wraps"][number];
export type Entry = InferResponseType<typeof client.entries.$get, 200>["entries"][number] & {
  body?: string;
};
export type CreationOptions = PublicKeyCredentialCreationOptionsJSON;
export type RequestOptions = PublicKeyCredentialRequestOptionsJSON;
export type WrapsResponse = InferResponseType<(typeof client)["key-wraps"]["$get"], 200>;
export type EntriesResponse = InferResponseType<typeof client.entries.$get, 200>;

type RegisterVerifyJson = InferRequestType<
  (typeof client.auth.passkeys.register.verify)["$post"]
>["json"];
type LoginVerifyJson = InferRequestType<
  (typeof client.auth.passkeys.login.verify)["$post"]
>["json"];

export function registerVerifyJson(credential: RegistrationResponseJSON): RegisterVerifyJson {
  return credential as unknown as RegisterVerifyJson;
}

export function loginVerifyJson(credential: AuthenticationResponseJSON): LoginVerifyJson {
  return credential as unknown as LoginVerifyJson;
}

export async function read<T>(response: Response): Promise<T> {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? `HTTP ${response.status}`);
  return data;
}
