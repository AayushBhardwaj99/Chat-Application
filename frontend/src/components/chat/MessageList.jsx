import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { ChatHeader } from "./ChatHeader";
import { DeleteDialog, SelectionToolbar } from "./MessageActions";
import useScrollToBottom from "../../hooks/useScrollToButton";
import { useSelectedConversation } from "../../hooks/useSelectedConversation";
import { useChatStore } from "../../store/useChatStore";
import { MessageBubble } from "./MessageBubble";

const dayFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: "long" });

function sharesGroup(message, neighbor) {
  return neighbor?.role === message.role &&
    neighbor.sentAt?.toDateString() === message.sentAt?.toDateString() &&
    (!message.sentAt || Math.abs(neighbor.sentAt - message.sentAt) <= 5 * 60_000);
}

export function MessageList({ sidebarCollapsed, onToggleSidebar }) {
  const { activeConversation, activeConversationId } = useSelectedConversation(true);
  const isLoading = useChatStore((state) => state.isMessagesLoading);
  const messages = activeConversation?.messages ?? [];
  const [scrollRef, contentRef] = useScrollToBottom(activeConversationId, messages.at(-1)?.id);
  const [selection, setSelection] = useState(null);
  const [pending, setPending] = useState(null);
  const returnFocus = useRef(null);
  const selected = messages.filter((message) => selection?.has(message.id));
  const latest = messages.at(-1);
  const announceIncoming = latest?.justArrived && latest.role === "them";

  const exitSelection = useCallback(() => {
    setSelection(null);
    requestAnimationFrame(() => {
      const target = returnFocus.current;
      (target?.isConnected ? target : scrollRef.current)?.focus({ preventScroll: true });
    });
  }, [scrollRef]);

  useEffect(() => {
    if (!selection || pending) return;
    function onKey(event) {
      if (event.key === "Escape") exitSelection();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selection, pending, exitSelection]);

  function toggle(id, trigger) {
    if (!selection) returnFocus.current = trigger;
    setSelection((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const [{ today, yesterday }] = useState(() => {
    const date = new Date();
    const today = date.toDateString();
    date.setDate(date.getDate() - 1);
    return { today, yesterday: date.toDateString() };
  });

  return (
    <>
    {selection ? (
      <SelectionToolbar
        count={selected.length}
        total={messages.length}
        onClose={exitSelection}
        onAll={() => setSelection(new Set(selected.length === messages.length ? [] : messages.map((item) => item.id)))}
        onDelete={() => setPending(selected)}
      />
    ) : <ChatHeader sidebarCollapsed={sidebarCollapsed} onToggleSidebar={onToggleSidebar} />}
    <div className="conversation-surface">
      <div ref={scrollRef} className="conversation-scroll" role="region" aria-label="Messages" aria-busy={isLoading} tabIndex={0}>
        <div ref={contentRef} className="conversation-messages">
          {messages.length === 0 && (
            <p role="status" className="conversation-status">
              {isLoading || !activeConversation ? "Loading conversation…" : "No messages yet."}
            </p>
          )}
          {messages.map((message, index) => {
            const previous = messages[index - 1];
            const next = messages[index + 1];
            const day = message.sentAt?.toDateString();
            const startsDay = day && day !== "Invalid Date" && previous?.sentAt?.toDateString() !== day;
            const joinsPrevious = sharesGroup(message, previous);
            const joinsNext = sharesGroup(message, next);

            return (
              <Fragment key={message.id}>
                {startsDay && (
                  <div className="conversation-day">
                    <span>{day === today ? "Today" : day === yesterday ? "Yesterday" : dayFormatter.format(message.sentAt)}</span>
                  </div>
                )}
                <MessageBubble
                  message={message}
                  joinsPrevious={joinsPrevious}
                  joinsNext={joinsNext}
                  selecting={!!selection}
                  selected={selection?.has(message.id)}
                  onToggle={(trigger) => toggle(message.id, trigger)}
                  onDelete={(trigger) => {
                    returnFocus.current = trigger;
                    setPending([message]);
                  }}
                />
              </Fragment>
            );
          })}
        </div>
      </div>
    </div>
    <div className="sr-only" role="status">
      {announceIncoming && <span key={latest.id}>{activeConversation?.peer.name}: {latest.text || "Sent an attachment"}</span>}
    </div>
    {pending && (
      <DeleteDialog
        messages={pending}
        onCancel={() => setPending(null)}
        onSuccess={() => {
          setPending(null);
          exitSelection();
        }}
      />
    )}
    </>
  );
}
