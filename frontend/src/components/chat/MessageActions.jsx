import { useLayoutEffect, useRef, useState } from "react";
import { Copy, ListChecks, LoaderCircle, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";
import { useChatStore } from "../../store/useChatStore";
import { feedback } from "../../store/connections";

export function SelectionToolbar({ count, total, onClose, onAll, onDelete }) {
  const close = useRef(null);
  useLayoutEffect(() => close.current.focus({ preventScroll: true }), []);
  return (
    <header className="workspace-header selection-toolbar">
      <button ref={close} aria-label="Exit selection" onClick={onClose}><X /></button>
      <strong aria-live="polite">{count} selected</strong>
      <button onClick={onAll}>{count === total ? "Deselect all" : "Select all"}</button>
      <button className="danger" aria-label="Delete selected messages" disabled={!count} onClick={onDelete}>
        <Trash2 />
      </button>
    </header>
  );
}

export function MessageMenu({ anchor, text, onSelect, onDelete, onClose }) {
  const menu = useRef(null);
  useLayoutEffect(() => {
    const panel = menu.current;
    panel.showModal();
    const rect = anchor.current.getBoundingClientRect();
    panel.style.left = Math.max(8, Math.min(rect.left, innerWidth - panel.offsetWidth - 8)) + "px";
    panel.style.top = (rect.bottom + panel.offsetHeight + 12 < innerHeight
      ? rect.bottom + 5 : Math.max(8, rect.top - panel.offsetHeight - 5)) + "px";
    return () => panel.close();
  }, [anchor]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Message copied");
    } catch {
      toast.error("Clipboard access unavailable. Select the text to copy it.");
    }
  }

  return (
    <dialog ref={menu} className="message-menu" aria-label="Message actions"
      onCancel={onClose}
      onPointerDown={(event) => {
        if (event.target === menu.current) onClose();
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (event.target.closest("button")) onClose();
      }}>
      {text && <button onClick={copy}><Copy /> Copy text</button>}
      <button onClick={onSelect}><ListChecks /> Select messages</button>
      <button className="danger" onClick={onDelete}><Trash2 /> Delete message</button>
    </dialog>
  );
}

export function DeleteDialog({ messages, onCancel, onSuccess }) {
  const dialog = useRef(null);
  const cancel = useRef(null);
  const [scope, setScope] = useState("self");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const count = messages.length;
  const own = messages.every((message) => message.role === "me");
  const deleteMessages = useChatStore((state) => state.deleteMessages);

  useLayoutEffect(() => {
    const panel = dialog.current;
    panel.showModal();
    cancel.current.focus();
    return () => panel.close();
  }, []);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const deleted = await deleteMessages(messages.map((message) => message.id), scope);
      if (!deleted) return;
      onSuccess();
      toast.success(deleted === 1 ? "Message deleted." : deleted + " messages deleted.");
    } catch (failure) {
      setError(feedback(failure, "Could not delete messages. Check your connection and retry."));
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="delete-dialog" role="alertdialog" aria-labelledby="delete-title"
      aria-describedby="delete-note"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}>
      <span className="delete-symbol"><Trash2 size={20} /></span>
      <h2 id="delete-title">{count === 1 ? "Delete message?" : `Delete ${count} messages?`}</h2>
      <p id="delete-note">{scope === "everyone"
        ? "Remove the selected messages from both sides of this chat."
        : "Remove the selected messages from your view only."}</p>
      <fieldset disabled={busy} aria-label="Deletion scope">
        <label><input type="radio" name="scope" checked={scope === "self"} onChange={() => setScope("self")} />Delete for me</label>
        {own ? (
          <label><input type="radio" name="scope" checked={scope === "everyone"} onChange={() => setScope("everyone")} />Delete for everyone</label>
        ) : <p>Only messages you sent can be deleted for everyone.</p>}
      </fieldset>
      {count > 500 && <p role="alert">Select up to 500 messages at a time.</p>}
      {error && <p role="alert">{error}</p>}
      <div className="delete-buttons">
        <button ref={cancel} disabled={busy} onClick={onCancel}>Cancel</button>
        <button disabled={busy || count > 500} onClick={confirm}>
          {busy ? <><LoaderCircle className="composer-spinner" size={16} /> Deleting…</> : "Delete"}
        </button>
      </div>
    </dialog>
  );
}
