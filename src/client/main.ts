import {
  client,
  loginVerifyJson,
  read,
  registerVerifyJson,
  type CreationOptions,
  type EntriesResponse,
  type Entry,
  type KeyWrap,
  type RequestOptions,
  type User,
  type WrapsResponse,
} from "./api.ts";
import {
  decryptEntry,
  derivePrfWrapKey,
  deriveRecoveryWrapKey,
  encryptEntry,
  fromB64,
  generateKek,
  generateRecoveryCode,
  randomBytes,
  toB64,
  unwrapKek,
  wrapKek,
} from "./crypto.ts";
import { paint as renderView } from "./ui.tsx";
import { createPasskey, getPasskey } from "./webauthn.ts";

const DAY_START_HOUR = 4;
const DAY_PATH = /^\/(\d{4}-\d{2}-\d{2})$/;

function diaryDay(instant: Date): string {
  const shifted = new Date(instant.getTime());
  if (shifted.getHours() < DAY_START_HOUR) shifted.setDate(shifted.getDate() - 1);
  return formatDay(shifted);
}

function currentDiaryDay(now = new Date()): string {
  return diaryDay(now);
}

function shiftDiaryDay(day: string, delta: number): string {
  const [year, month, date] = day.split("-").map(Number);
  return formatDay(new Date(year, month - 1, date + delta, 12));
}

function dayFromPath(pathname: string): string | null {
  const match = DAY_PATH.exec(pathname);
  if (!match) return null;
  const day = match[1];
  return shiftDiaryDay(day, 0) === day ? day : null;
}

function dayPath(day: string): string {
  return `/${day}`;
}

function formatDay(value: Date): string {
  const year = String(value.getFullYear());
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const date = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${date}`;
}

const app = document.querySelector("#app");
if (!(app instanceof HTMLElement)) throw new Error("#app is missing");
const root = app;

let user: User | null = null;
let kek: CryptoKey | null = null;
let lastPrf: Uint8Array<ArrayBuffer> | null = null;
let pendingRecoveryCode: string | null = null;
let needsRecovery = false;
let entries: Entry[] = [];
let day = dayFromPath(location.pathname) ?? currentDiaryDay();

function visibleEntries(): Entry[] {
  return entries.filter((entry) => diaryDay(new Date(entry.created_at)) === day);
}

function syncDayPath(replace: boolean): void {
  const path = dayPath(day);
  if (location.pathname === path) return;
  if (replace) history.replaceState(null, "", path);
  else history.pushState(null, "", path);
}

function goDay(next: string): void {
  day = next;
  syncDayPath(false);
  paint();
}

function paint(): void {
  const today = currentDiaryDay();
  if (user && !pendingRecoveryCode && !needsRecovery) syncDayPath(true);
  renderView(
    root,
    {
      user,
      pendingRecoveryCode,
      needsRecovery,
      day,
      canWrite: day === today,
      canGoNext: day < today,
      entries: visibleEntries(),
    },
    {
      login: () => {
        void login().then(paint).catch(setError);
      },
      logout: () => {
        void client.auth.logout
          .$post()
          .then((res) => read(res))
          .then(() => {
            user = null;
            kek = null;
            lastPrf = null;
            entries = [];
            pendingRecoveryCode = null;
            needsRecovery = false;
            paint();
          })
          .catch(setError);
      },
      register: (inviteToken, displayName) => {
        void register(inviteToken, displayName).then(paint).catch(setError);
      },
      continueDiary: () => {
        pendingRecoveryCode = null;
        void loadEntries().then(paint).catch(setError);
      },
      recover: (code) => {
        void recover(code).then(paint).catch(setError);
      },
      writeEntry: (body) => {
        void writeEntry(body).then(paint).catch(setError);
      },
      decryptEntry: (entryId) => {
        void decryptTapped(entryId).then(paint).catch(setError);
      },
      prevDay: () => {
        goDay(shiftDiaryDay(day, -1));
      },
      nextDay: () => {
        const today = currentDiaryDay();
        const next = shiftDiaryDay(day, 1);
        if (next <= today) goDay(next);
      },
    },
  );
}

function setError(value: unknown): void {
  alert(value instanceof Error ? value.message : String(value));
  paint();
}

async function saveWraps(
  nextKek: CryptoKey,
  prf: Uint8Array<ArrayBuffer>,
  recoveryCode: string,
): Promise<void> {
  const prfSalt = randomBytes(16);
  const recoverySalt = randomBytes(16);
  const prfWrapped = await wrapKek(nextKek, await derivePrfWrapKey(prf, prfSalt));
  const recoveryWrapped = await wrapKek(
    nextKek,
    await deriveRecoveryWrapKey(recoveryCode, recoverySalt),
  );
  await read<{ ok: true }>(
    await client["key-wraps"].$post({
      json: {
        wraps: [
          {
            wrap_kind: "passkey_prf",
            wrap_salt: toB64(prfSalt),
            wrap_iv: toB64(prfWrapped.iv),
            wrapped_kek: toB64(prfWrapped.wrapped),
          },
          {
            wrap_kind: "recovery",
            wrap_salt: toB64(recoverySalt),
            wrap_iv: toB64(recoveryWrapped.iv),
            wrapped_kek: toB64(recoveryWrapped.wrapped),
          },
        ],
      },
    }),
  );
}

async function unlockWithPrf(prf: Uint8Array<ArrayBuffer>, wraps: KeyWrap[]): Promise<boolean> {
  const wrap = wraps.find((item) => item.wrap_kind === "passkey_prf");
  if (!wrap) return false;
  try {
    kek = await unwrapKek(
      await derivePrfWrapKey(prf, fromB64(wrap.wrap_salt)),
      fromB64(wrap.wrap_iv),
      fromB64(wrap.wrapped_kek),
    );
    needsRecovery = false;
    return true;
  } catch {
    kek = null;
    needsRecovery = true;
    return false;
  }
}

async function loadEntries(): Promise<void> {
  if (!user) return;
  const opened = new Map(
    entries.filter((entry) => entry.body).map((entry) => [entry.entry_id, entry.body]),
  );
  const result = await read<EntriesResponse>(await client.entries.$get());
  entries = result.entries.map((entry) => ({
    ...entry,
    body: opened.get(entry.entry_id),
  }));
}

async function afterAuth(nextUser: User, prf: Uint8Array<ArrayBuffer> | null): Promise<void> {
  user = nextUser;
  lastPrf = prf;
  if (!prf) throw new Error("この端末はパスキー PRF に対応していません");
  const { wraps } = await read<WrapsResponse>(await client["key-wraps"].$get());
  if (wraps.length === 0) {
    const nextKek = await generateKek();
    const recoveryCode = generateRecoveryCode();
    await saveWraps(nextKek, prf, recoveryCode);
    kek = nextKek;
    pendingRecoveryCode = recoveryCode;
    return;
  }
  await unlockWithPrf(prf, wraps);
  if (kek) await loadEntries();
}

async function login(): Promise<void> {
  const options = await read<RequestOptions>(await client.auth.passkeys.login.options.$post());
  const assertion = await getPasskey(options);
  const nextUser = await read<User>(
    await client.auth.passkeys.login.verify.$post({ json: loginVerifyJson(assertion.response) }),
  );
  await afterAuth(nextUser, assertion.prf);
}

async function register(inviteToken: string, displayName: string): Promise<void> {
  const options = await read<CreationOptions>(
    await client.auth.passkeys.register.options.$post({
      json: { invite_token: inviteToken, display_name: displayName },
    }),
  );
  const created = await createPasskey(options);
  const nextUser = await read<User>(
    await client.auth.passkeys.register.verify.$post({
      json: registerVerifyJson(created.response),
    }),
  );
  let prf = created.prf;
  if (!prf) {
    const assertion = await getPasskey(
      await read<RequestOptions>(await client.auth.passkeys.login.options.$post()),
    );
    await read<User>(
      await client.auth.passkeys.login.verify.$post({ json: loginVerifyJson(assertion.response) }),
    );
    prf = assertion.prf;
  }
  await afterAuth(nextUser, prf);
}

async function recover(code: string): Promise<void> {
  const { wraps } = await read<WrapsResponse>(await client["key-wraps"].$get());
  const wrap = wraps.find((item) => item.wrap_kind === "recovery");
  if (!wrap) throw new Error("リカバリー用の鍵がありません");
  kek = await unwrapKek(
    await deriveRecoveryWrapKey(code, fromB64(wrap.wrap_salt)),
    fromB64(wrap.wrap_iv),
    fromB64(wrap.wrapped_kek),
  );
  needsRecovery = false;
  if (lastPrf) {
    const prfSalt = randomBytes(16);
    const prfWrapped = await wrapKek(kek, await derivePrfWrapKey(lastPrf, prfSalt));
    await read<{ ok: true }>(
      await client["key-wraps"].$post({
        json: {
          wraps: [
            {
              wrap_kind: "passkey_prf",
              wrap_salt: toB64(prfSalt),
              wrap_iv: toB64(prfWrapped.iv),
              wrapped_kek: toB64(prfWrapped.wrapped),
            },
          ],
        },
      }),
    );
  }
  await loadEntries();
}

async function ensureKek(): Promise<void> {
  if (kek) return;
  await login();
  if (!kek) throw new Error("鍵を解除できませんでした");
}

async function writeEntry(body: string): Promise<void> {
  if (!user || !body) return;
  await ensureKek();
  if (!user || !kek) return;
  const entryId = crypto.randomUUID();
  const encrypted = await encryptEntry(kek, entryId, user.id, body);
  await read<{ entry_id: string }>(
    await client.entries.$post({
      json: { entry_id: entryId, iv: toB64(encrypted.iv), ciphertext: toB64(encrypted.ciphertext) },
    }),
  );
  await loadEntries();
}

async function decryptTapped(entryId: string): Promise<void> {
  await login();
  if (!kek) return;
  const entry = entries.find((item) => item.entry_id === entryId);
  if (!entry?.iv || !entry.ciphertext) throw new Error("暗号文がありません");
  try {
    entry.body = await decryptEntry(
      kek,
      entry.entry_id,
      entry.author_id,
      fromB64(entry.iv),
      fromB64(entry.ciphertext),
    );
  } catch {
    throw new Error("復号できませんでした");
  }
}

window.addEventListener("popstate", () => {
  day = dayFromPath(location.pathname) ?? currentDiaryDay();
  paint();
});

try {
  user = await read<User>(await client.auth.me.$get());
  if (user) await loadEntries();
} catch {
  user = null;
}
paint();
