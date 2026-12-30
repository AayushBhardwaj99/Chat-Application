import { useState } from "react";
import { Modal } from "@heroui/react";
import { ArrowRight, Ban, ChevronRight, Copy, LockKeyhole, RefreshCw, Share2, ShieldCheck, UserPlus } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { CodeScanner } from "./CodeScanner";
import { normalizeCode, validCode } from "../../lib/connectionCode";
import { useChatStore } from "../../store/useChatStore";
import { PageControls } from "./ConnectionList";

const titles = {
  add: "Make a connection.", me: "My Vaelith ID", blocked: "Blocked connections",
  rotate: "Regenerate Vaelith ID?", remove: "Remove connection?", block: "Block user?",
  history: "Block user?", unblock: "Unblock this connection?",
};

function AddConnection({ busy, close }) {
  const [code, setCode] = useState("");
  const perform = useChatStore(state => state.perform);
  const valid = validCode(code);
  const [manual, setManual] = useState(0);
  return (
    <form className="cn-form" onSubmit={event => {
      event.preventDefault();
      if (valid && !busy) perform("add", code);
    }}>
      <p>Enter or scan a friend's Vaelith ID to send a private connection request.</p>
      <label htmlFor="veyra-code">Vaelith ID</label>
      <input id="veyra-code" autoFocus autoComplete="off" autoCorrect="off" spellCheck={false}
        placeholder="VY-XXXX-XXXX-XXXX" value={code} disabled={busy} aria-describedby="code-hint"
        onChange={event => {
          setManual(value => value + 1);
          setCode(normalizeCode(event.target.value));
        }} />
      <small id="code-hint">{code && !valid ? "Use VY-XXXX-XXXX-XXXX with digits and letters except I, L, O and U." :
        <><LockKeyhole size={13} />Messaging unlocks only after they accept.</>}</small>
      <button className="cn-button primary" disabled={!valid || busy}>{busy ? "Sending…" : "Send connection request"} <ArrowRight size={16} /></button>
      <div className="cn-divider">or</div>
      <CodeScanner key={manual} onCode={setCode} disabled={busy} />
      <button className="cn-link" type="button" disabled={busy} onClick={close}>Cancel</button>
    </form>
  );
}

function CodeCard({ code }) {
  const [feedback, setFeedback] = useState("");
  async function exchange(share) {
    const { me, dialog, offline } = useChatStore.getState();
    if (!me.ready || me.veyraId !== code || dialog?.action !== "me" || offline) return;
    setFeedback("");
    const text = `Connect with me on Vaelith.\n\nMy Vaelith ID: ${code}\n\nEnter this code in Add Connection to send me a request.`;
    try {
      if (share && navigator.share && (!navigator.canShare || navigator.canShare({ text }))) {
        await navigator.share({ text });
        return;
      }
      await navigator.clipboard.writeText(code);
      setFeedback(share ? "Sharing unavailable. ID copied." : "Copied");
    } catch (error) {
      if (error.name !== "AbortError") setFeedback("Select the code above to copy it manually.");
    }
  }
  return <div className="cn-code">
    <QRCodeSVG value={code} size={168} level="M" marginSize={4} title="My Vaelith ID QR code" />
    <span>Scan to fill in my Vaelith ID</span>
    <strong>{code}</strong>
    <div className="connection-line">
      <button className="cn-button" onClick={() => exchange(false)}><Copy size={15} />Copy ID</button>
      <button className="cn-button primary" onClick={() => exchange(true)}><Share2 size={15} />Share ID</button>
    </div>
    {feedback && <span role="status">{feedback}</span>}
  </div>;
}

function Identity({ busy }) {
  const me = useChatStore(state => state.me);
  const offline = useChatStore(state => state.offline);
  const show = useChatStore(state => state.showDialog);
  const perform = useChatStore(state => state.perform);
  if (offline || busy) return <p role="status">{offline ? "Reconnect to view your ID." : "Updating…"}</p>;
  if (!me.ready) return <PageControls kind="me" />;
  return <>
    <CodeCard code={me.veyraId} />
    <button className="cn-option" role="switch" aria-checked={me.allowConnectionRequests}
      onClick={() => perform("preferences", !me.allowConnectionRequests)} disabled={busy || me.loading}>
      <b>Allow new connection requests</b><span className="cn-switch" />
    </button>
    <button className="cn-option" disabled={busy || me.loading} onClick={() => show("rotate")}><RefreshCw size={16} />Regenerate Vaelith ID<ChevronRight size={16} /></button>
    <button className="cn-option" disabled={busy} onClick={() => show("blocked")}><Ban size={16} />Blocked connections<ChevronRight size={16} /></button>
  </>;
}

function Blocked() {
  const page = useChatStore(state => state.blocked);
  const show = useChatStore(state => state.showDialog);
  return <>
    <p>Identities are private. Unblocking requires a new approved request before you can chat.</p>
    {page.items.map(row => <div className="cn-option" key={row.id}>
      <span>Blocked connection · {row.id.slice(-6)}</span>
      <button className="cn-link" onClick={() => show("unblock", row)}>Unblock</button>
    </div>)}
    {page.ready && !page.items.length && <p role="status">No blocked connections.</p>}
    <PageControls kind="blocked" />
    <button className="cn-link" onClick={() => show("me")}>Back to My Vaelith ID</button>
  </>;
}

function Confirm({ action, row, busy, close }) {
  const perform = useChatStore(state => state.perform);
  const show = useChatStore(state => state.showDialog);
  const messages = {
    rotate: "Your old Vaelith ID will stop working. Existing connections and pending requests will remain unchanged.",
    remove: "New messaging will be disabled. Your chat history will remain available. Reconnecting requires a new approved request.",
    unblock: "The identity behind this reference is unavailable. Unblocking does not restore messaging. A new approved request is required.",
  };
  const cancel = () => {
    if (action === "rotate") show("me");
    else if (action === "unblock") show("blocked");
    else close();
  };
  return <>
    {row && <strong>{row.user?.fullName || (action === "unblock" ? "Blocked connection · " + row.id.slice(-6) : "Previous conversation")}</strong>}
    <p>{messages[action] ?? "Blocking ends this connection or request and stops new messages. Existing chat history will remain available."}</p>
    <div className="connection-line">
      <button className="cn-button" disabled={busy} onClick={cancel}>Cancel</button>
      <button className="cn-button primary" disabled={busy} onClick={() => perform(action, row)}>
        {busy ? "Working…" : titles[action].split(" ")[0]}
      </button>
    </div>
  </>;
}

export function ConnectionDialog() {
  const dialog = useChatStore(state => state.dialog);
  const error = useChatStore(state => state.dialogError);
  const show = useChatStore(state => state.showDialog);
  const busy = useChatStore(state => state.busy.includes(dialog?.row?.id ?? (dialog?.action === "add" ? "add" : "me")));
  if (!dialog) return null;
  const { action, row } = dialog;
  const close = () => show(null);
  const Icon = action === "add" ? UserPlus : ShieldCheck;
  return (
    <Modal.Backdrop key={action} isOpen isDismissable={!busy} isKeyboardDismissDisabled={busy}
      onOpenChange={open => { if (!open && !busy) close(); }} className="cn-overlay">
      <Modal.Container size="sm" placement="center" scroll="inside">
        <Modal.Dialog className="cn-dialog">
          <Modal.Header>
            <span className="cn-symbol"><Icon size={21} /></span>
            <Modal.Heading>{titles[action]}</Modal.Heading>
            {!busy && <Modal.CloseTrigger aria-label="Close" />}
          </Modal.Header>
          <Modal.Body key={action} className="cn-body">
            {action === "add" ? <AddConnection busy={busy} close={close} /> :
              action === "me" ? <Identity busy={busy} /> :
              action === "blocked" ? <Blocked /> :
              <Confirm action={action} row={row} busy={busy} close={close} />}
            {error && <p role="alert">{error}</p>}
          </Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
