const HKDF_INFO_UTF8 = "yogi-kek-wrap";
const PBKDF2_ITERATIONS = 600_000;

export function toB64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function fromB64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

export async function generateKek(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}

export async function derivePrfWrapKey(
  prf: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", prf, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt,
      info: new TextEncoder().encode(HKDF_INFO_UTF8),
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function deriveRecoveryWrapKey(
  code: string,
  salt: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(code),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function wrapKek(
  kek: CryptoKey,
  wrapKey: CryptoKey,
): Promise<{ iv: Uint8Array; wrapped: Uint8Array }> {
  const raw = await crypto.subtle.exportKey("raw", kek);
  const iv = randomBytes(12);
  const wrapped = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, wrapKey, raw),
  );
  return { iv, wrapped };
}

export async function unwrapKek(
  wrapKey: CryptoKey,
  iv: Uint8Array<ArrayBuffer>,
  wrapped: Uint8Array<ArrayBuffer>,
): Promise<CryptoKey> {
  const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, wrapKey, wrapped);
  return crypto.subtle.importKey("raw", raw, "AES-GCM", true, ["encrypt", "decrypt"]);
}

function entryAad(entryId: string, authorId: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(`${entryId}:${authorId}`);
}

export async function encryptEntry(
  kek: CryptoKey,
  entryId: string,
  authorId: string,
  body: string,
): Promise<{ iv: Uint8Array; ciphertext: Uint8Array }> {
  const iv = randomBytes(12);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: entryAad(entryId, authorId) },
      kek,
      new TextEncoder().encode(body),
    ),
  );
  return { iv, ciphertext };
}

export async function decryptEntry(
  kek: CryptoKey,
  entryId: string,
  authorId: string,
  iv: Uint8Array<ArrayBuffer>,
  ciphertext: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: entryAad(entryId, authorId) },
    kek,
    ciphertext,
  );
  return new TextDecoder().decode(plain);
}

export function generateRecoveryCode(): string {
  return Array.from(randomBytes(18), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
