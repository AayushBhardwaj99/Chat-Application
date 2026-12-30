import { Plus } from "lucide-react";
import { useAuthStore } from "../../store/useAuthStore";
import conversationArt from "./glass-conversation-hero.webp";

export function NoConversationPlaceholder({ onStartChat }) {
  const name = useAuthStore((state) => state.authUser?.fullName);
  const firstName = name?.trim().split(/\s+/)[0];

  return (
    <section className="workspace-welcome">
      <div className="welcome-content">
        <img src={conversationArt} alt="" width="1672" height="941" draggable={false} />
        <h1>
          {firstName ? "Welcome back, " : "Welcome to "}
          <em>{firstName || "Vaelith"}.</em>
        </h1>
        <p>Pick up where you left off, or start something new.</p>
        <button type="button" className="welcome-action" onClick={onStartChat}>
          <Plus size={17} aria-hidden />
          Start a new chat
        </button>
      </div>
    </section>
  );
}
