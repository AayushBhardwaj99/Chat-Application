import { Fragment, useState } from "react";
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

export function MessageList() {
  const { activeConversation, activeConversationId } = useSelectedConversation();
  const isLoading = useChatStore((state) => state.isMessagesLoading);
  const messages = activeConversation?.messages ?? [];
  const [scrollRef, contentRef] = useScrollToBottom(activeConversationId, messages.at(-1)?.id);

  const [{ today, yesterday }] = useState(() => {
    const date = new Date();
    const today = date.toDateString();
    date.setDate(date.getDate() - 1);
    return { today, yesterday: date.toDateString() };
  });

  return (
    <div className="conversation-surface">
      <div ref={scrollRef} className="conversation-scroll" aria-label="Messages" tabIndex={0}>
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
                <MessageBubble message={message} joinsPrevious={joinsPrevious} joinsNext={joinsNext} />
              </Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}
