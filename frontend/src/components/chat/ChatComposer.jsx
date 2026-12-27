import { ArrowUp, LoaderIcon, Paperclip } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import useKeyboardSound from "../../hooks/useKeyboardSound";
import { useChatStore } from "../../store/useChatStore";
import { useSelectedConversation } from "../../hooks/useSelectedConversation";
import { useTypingSender } from "../../hooks/useTyping";

export function ChatComposer() {
  const composerText = useChatStore((state) => state.composerText);
  const isSoundEnabled = useChatStore((state) => state.isSoundEnabled);
  const sendMediaMessage = useChatStore((state) => state.sendMediaMessage);
  const isSendingMedia = useChatStore((state) => state.isSendingMedia);
  const sendTextMessage = useChatStore((state) => state.sendTextMessage);
  const setComposerText = useChatStore((state) => state.setComposerText);
  const { activeConversationId } = useSelectedConversation();
  const reportTyping = useTypingSender(activeConversationId);
  const { playRandomKeyStrokeSound } = useKeyboardSound();
  const mediaInputRef = useRef(null);
  const inputRef = useRef(null);
  const lastHeight = useRef(0);
  const [isSending, setIsSending] = useState(false);
  const canSend = !!composerText.trim() && !isSending;

  useLayoutEffect(() => {
    const input = inputRef.current;
    const previous = lastHeight.current;
    const height = input.offsetHeight;
    lastHeight.current = height;
    if (!previous || previous === height || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const animation = input.animate(
      [{ height: previous + "px" }, { height: height + "px" }],
      { duration: 150, easing: "ease-out" }
    );
    return () => animation.cancel();
  }, [composerText]);

  const playSoundIfEnabled = () => {
    if (isSoundEnabled) playRandomKeyStrokeSound();
  };

  const handleSend = async (event) => {
    event.preventDefault();
    if (!canSend) return;
    reportTyping(false);
    setIsSending(true);
    try {
      const didSendMessage = await sendTextMessage(activeConversationId);
      if (didSendMessage) playSoundIfEnabled();
    } finally {
      setIsSending(false);
    }
  };

  const handleComposerTextChange = (event) => {
    setComposerText(event.target.value);
    reportTyping(Boolean(event.target.value.trim()));
    playSoundIfEnabled();
  };

  const handleMediaPick = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const didSendMessage = await sendMediaMessage({
      conversationId: activeConversationId,
      file,
    });

    if (didSendMessage) playSoundIfEnabled();
  };

  return (
    <footer className="conversation-footer">
      {isSendingMedia ? (
        <div className="composer-upload" role="status">
          <LoaderIcon
            className="size-4 shrink-0 animate-spin text-accent"
            strokeWidth={2}
            aria-hidden
          />
          <span className="truncate">Uploading media…</span>
        </div>
      ) : null}
      <form className="conversation-composer" onSubmit={handleSend}>
        <input
          ref={mediaInputRef}
          type="file"
          accept="image/*,video/*"
          className="sr-only"
          disabled={isSendingMedia}
          tabIndex={-1}
          aria-hidden
          onChange={handleMediaPick}
        />
        <button
          type="button"
          disabled={isSendingMedia}
          className="composer-attach"
          aria-label="Attach a photo or video"
          title="Attach a photo or video"
          onClick={() => mediaInputRef.current?.click()}
        >
          <Paperclip size={19} aria-hidden />
        </button>
        <textarea
          ref={inputRef}
          aria-label="Message"
          placeholder="Write a message..."
          rows={1}
          value={composerText}
          onChange={handleComposerTextChange}
          onBlur={() => reportTyping(false)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing
                && !window.matchMedia("(width < 1024px) and (pointer: coarse)").matches) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button
          type="submit"
          className="composer-send"
          aria-label={isSending ? "Sending message" : "Send message"}
          title="Send message"
          disabled={!canSend}
        >
          {isSending ? <LoaderIcon className="composer-spinner" size={18} aria-hidden /> : <ArrowUp size={19} aria-hidden />}
        </button>
      </form>
      <span className="sr-only" role="status">{isSending ? "Sending message…" : ""}</span>
    </footer>
  );
}
