import { withTransform } from "../../lib/imagekit";
import { MessageVideo } from "./MessageVideo";

const IMAGE_TRANSFORM = "q-auto,w-640,f-auto";

export function MessageBubble({ message, joinsPrevious, joinsNext }) {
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
      data-joins-previous={joinsPrevious}
      data-joins-next={joinsNext}
    >
      <div className={`message-bubble${hasMedia ? " message-bubble-media" : ""}`}>
        {message.imageUrl && (
          <div className="message-image">
            <img src={withTransform(message.imageUrl, IMAGE_TRANSFORM)} alt="Photo attachment" />
            {overlayTime && time}
          </div>
        )}
        {message.videoUrl && <MessageVideo src={message.videoUrl} />}
        {message.text && <p className="message-text">{message.text}</p>}
        {!overlayTime && time}
      </div>
    </div>
  );
}
