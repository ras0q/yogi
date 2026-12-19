import { useState } from "hono/jsx";
import { render } from "hono/jsx/dom";
import type { Entry, User } from "./api.ts";

export type View = {
  user: User | null;
  pendingRecoveryCode: string | null;
  needsRecovery: boolean;
  day: string;
  canWrite: boolean;
  canGoNext: boolean;
  entries: Entry[];
};

export type Actions = {
  login: () => void;
  logout: () => void;
  register: (inviteToken: string, displayName: string) => void;
  continueDiary: () => void;
  recover: (code: string) => void;
  writeEntry: (body: string) => void;
  decryptEntry: (entryId: string) => void;
  prevDay: () => void;
  nextDay: () => void;
};

export function paint(root: HTMLElement, view: View, actions: Actions): void {
  render(<App view={view} actions={actions} />, root);
}

function App(props: { view: View; actions: Actions }) {
  const { view, actions } = props;
  return (
    <>
      <header>
        <h1>yogi</h1>
        {view.user ? (
          <div>
            {view.user.display_name}{" "}
            <button id="logout" type="button" onClick={actions.logout}>
              ログアウト
            </button>
          </div>
        ) : null}
      </header>
      <Body view={view} actions={actions} />
    </>
  );
}

function Body(props: { view: View; actions: Actions }) {
  const { view, actions } = props;
  if (view.pendingRecoveryCode) {
    return <RecoveryNotice code={view.pendingRecoveryCode} onContinue={actions.continueDiary} />;
  }
  if (view.user && view.needsRecovery) {
    return <RecoveryForm onRecover={actions.recover} />;
  }
  if (view.user) {
    return <Diary view={view} actions={actions} />;
  }
  return <Auth actions={actions} />;
}

function RecoveryNotice(props: { code: string; onContinue: () => void }) {
  const [saved, setSaved] = useState(false);
  return (
    <section>
      <h2>リカバリーコード</h2>
      <p>このコードは再表示できません。保存してください。</p>
      <p class="recovery">{props.code}</p>
      <label>
        <input
          type="checkbox"
          id="saved-recovery"
          checked={saved}
          onChange={(event) => {
            setSaved((event.currentTarget as HTMLInputElement).checked);
          }}
        />{" "}
        保存した
      </label>
      <button id="continue-diary" type="button" disabled={!saved} onClick={props.onContinue}>
        日記へ
      </button>
    </section>
  );
}

function RecoveryForm(props: { onRecover: (code: string) => void }) {
  return (
    <section>
      <h2>リカバリー</h2>
      <p>パスキーから鍵を取り出せませんでした。リカバリーコードを入力してください。</p>
      <form
        id="recovery-form"
        onSubmit={(event) => {
          event.preventDefault();
          props.onRecover(formString(event.currentTarget, "code").trim());
        }}
      >
        <input name="code" autocomplete="off" required />
        <button type="submit">復号する</button>
      </form>
    </section>
  );
}

function Diary(props: { view: View; actions: Actions }) {
  const { view, actions } = props;
  return (
    <section>
      <nav class="day-nav">
        <button id="prev-day" type="button" onClick={actions.prevDay}>
          前日
        </button>
        <h2 id="day">{view.day}</h2>
        <button id="next-day" type="button" disabled={!view.canGoNext} onClick={actions.nextDay}>
          翌日
        </button>
      </nav>
      {view.canWrite ? (
        <form
          id="entry-form"
          onSubmit={(event) => {
            event.preventDefault();
            actions.writeEntry(formString(event.currentTarget, "body").trim());
          }}
        >
          <textarea
            name="body"
            rows={4}
            required
            placeholder={"今の気分は？\n内容は暗号化されるためあなた以外には見られません。"}
          />
          <button type="submit">書く</button>
        </form>
      ) : null}
      <div>
        {view.entries.map((entry) => {
          const text = entry.body ?? entry.ciphertext ?? "";
          return (
            <button
              class="entry"
              type="button"
              data-entry-id={entry.entry_id}
              onClick={() => {
                actions.decryptEntry(entry.entry_id);
              }}
            >
              <div>
                {entry.author_display_name} · {formatTime(entry.created_at)}
              </div>
              <div class={entry.body ? undefined : "cipher"}>{text}</div>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Auth(props: { actions: Actions }) {
  return (
    <>
      <section>
        <h2>ログイン</h2>
        <button id="login" type="button" onClick={props.actions.login}>
          パスキーでログイン
        </button>
      </section>
      <section>
        <h2>招待登録</h2>
        <form
          id="register-form"
          onSubmit={(event) => {
            event.preventDefault();
            props.actions.register(
              formString(event.currentTarget, "invite"),
              formString(event.currentTarget, "display_name"),
            );
          }}
        >
          <input name="invite" placeholder="招待トークン" required />
          <input name="display_name" placeholder="表示名" required maxLength={64} />
          <button type="submit">パスキーを登録</button>
        </form>
      </section>
    </>
  );
}

function formString(target: EventTarget | null, name: string): string {
  if (!(target instanceof HTMLFormElement)) return "";
  const value = new FormData(target).get(name);
  return typeof value === "string" ? value : "";
}

function formatTime(value: string): string {
  return new Date(value).toLocaleString("ja-JP");
}
