import {
  base64URLStringToBuffer,
  startAuthentication,
  startRegistration,
  type AuthenticationExtensionsClientOutputs,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";

function decodePrfEval(options: {
  publicKey?: { extensions?: { prf?: { eval?: { first?: unknown } } } };
}): void {
  const evalInput = options.publicKey?.extensions?.prf?.eval;
  if (evalInput && typeof evalInput.first === "string") {
    evalInput.first = base64URLStringToBuffer(evalInput.first);
  }
}

function copyBytes(value: BufferSource): Uint8Array<ArrayBuffer> {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  const copy = new Uint8Array(value.byteLength);
  copy.set(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
  return copy;
}

function readPrf(results: AuthenticationExtensionsClientOutputs): Uint8Array<ArrayBuffer> | null {
  const first = results.prf?.results?.first as BufferSource | string | undefined;
  if (!first) return null;
  if (typeof first === "string") return copyBytes(base64URLStringToBuffer(first));
  return copyBytes(first);
}

export async function createPasskey(optionsJSON: PublicKeyCredentialCreationOptionsJSON) {
  const response = await startRegistration({
    optionsJSON,
    overrideCreateOptions: (options) => {
      decodePrfEval(options);
      return options;
    },
  });
  return { response, prf: readPrf(response.clientExtensionResults) };
}

export async function getPasskey(optionsJSON: PublicKeyCredentialRequestOptionsJSON) {
  const response = await startAuthentication({
    optionsJSON,
    overrideGetOptions: (options) => {
      decodePrfEval(options);
      return options;
    },
  });
  return { response, prf: readPrf(response.clientExtensionResults) };
}
