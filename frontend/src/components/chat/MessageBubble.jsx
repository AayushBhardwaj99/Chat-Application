import { withTransform } from "../../lib/imagekit";
import { MessageVideo } from "./MessageVideo";
import { useEffect, useRef, useState } from "react";
import { Check, Ellipsis } from "lucide-react";
import { MessageMenu } from "./MessageActions";

const IMAGE_TRANSFORM = "q-auto,w-640,f-auto";

export function MessageBubble({ message, joinsPrevious, joinsNext, selecting, selected, onToggle, onDelete }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const timer = useRef(null);
  function stopPress() {
    clearTimeout(timer.current);
  }
  useEffect(() => stopPress, []);

  function showMenu() {
    stopPress();
    trigger.current?.focus({ preventScroll: true });
    setOpen(true);
  }
  const hasMedia = Boolean(message.imageUrl || message.videoUrl);
  const overlayTime = message.imageUrl && !message.text && !message.videoUrl;
  const time = message.time && Number.isFinite(message.sentAt?.getTime()) && (
    <time
      className={joinsNext ? "sr-only" : `message-time${overlayTime ? " message-time-overlay" : ""}`}
      dateTime={message.sentAt.toISOString()}
    >
      {message.time}
    </time>
  );

  return (
    <div
      className="message-row"
      data-side={message.role}
      data-arrived={message.justArrived || undefined}
      data-joins-previous={joinsPrevious}
      data-joins-next={joinsNext}
      data-selected={selected}
      onClick={selecting ? () => onToggle() : undefined}
    >
      <div className={`message-bubble${hasMedia ? " message-bubble-media" : ""}`}
        onContextMenu={(event) => {
          event.preventDefault();
          if (!selecting) showMenu();
        }}
        onPointerDown={(event) => {
          if (selecting || event.pointerType === "mouse" || event.target.closest("video")) return;
          timer.current = setTimeout(showMenu, 500);
        }}
        onPointerUp={stopPress}
        onPointerCancel={stopPress}
        onPointerMove={stopPress}
        onPointerLeave={stopPress}
      >
        {message.imageUrl && (
          <div className="message-image">
            <img loading="lazy" decoding="async" src={withTransform(message.imageUrl, IMAGE_TRANSFORM)} alt="Photo attachment" />
            {overlayTime && time}
          </div>
        )}
        {message.videoUrl && <MessageVideo poster={message.poster} src={message.videoUrl} />}
        {message.text && <p className="message-text">{message.text}</p>}
        {!overlayTime && time}
      </div>
      <button
        ref={trigger}
        className={selecting ? "message-check" : "message-options"}
        aria-label={selecting ? "Select message" : "Message actions"}
        aria-description={message.text || (hasMedia ? "Media attachment" : undefined)}
        role={selecting ? "checkbox" : undefined}
        aria-checked={selecting ? !!selected : undefined}
        aria-haspopup={selecting ? undefined : "dialog"}
        onClick={selecting ? (event) => {
          event.stopPropagation();
          onToggle(trigger.current);
        } : showMenu}
      >
        {selecting ? selected && <Check size={15} /> : <Ellipsis size={17} />}
      </button>
      {open && !selecting && (
        <MessageMenu
          anchor={trigger}
          text={message.text}
          onSelect={() => onToggle(trigger.current)}
          onDelete={() => onDelete(trigger.current)}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
