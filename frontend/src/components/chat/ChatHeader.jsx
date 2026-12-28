import { Avatar, Button } from "@heroui/react";
import { ChevronLeft, PanelLeft, Volume2, VolumeX, X } from "lucide-react";
import { AvatarWithOnlineIndicator } from "./AvatarWithOnlineIndicator";
import { ThemePresetPicker } from "../ThemePresetPicker";
import { ThemeToggle } from "../ThemeToggle";
import { useChatStore } from "../../store/useChatStore";
import { useSelectedConversation } from "../../hooks/useSelectedConversation";
import { usePeerTyping } from "../../hooks/useTyping";

export function ChatHeader({ sidebarCollapsed, onToggleSidebar }) {
  const isSoundEnabled = useChatStore((state) => state.isSoundEnabled);
  const setActiveConversationId = useChatStore((state) => state.setActiveConversationId);
  const setSoundEnabled = useChatStore((state) => state.setSoundEnabled);
  const { activeConversation, activeConversationId, isLargeScreen, canSend } = useSelectedConversation();
  const peer = activeConversation?.peer;
  const typing = usePeerTyping(canSend ? activeConversationId : null);
  const soundLabel = isSoundEnabled ? "Mute sounds" : "Enable sounds";

  return (
    <header className={`workspace-header${peer ? " conversation-header" : ""}`}>
      <Button
        variant="ghost"
        size="sm"
        isIconOnly
        className="tablet-sidebar-toggle"
        aria-label={sidebarCollapsed ? "Show conversation list" : "Hide conversation list"}
        aria-expanded={!sidebarCollapsed}
        onPress={onToggleSidebar}
      >
        <PanelLeft aria-hidden />
      </Button>
      {activeConversationId && !isLargeScreen && (
        <Button
          variant="ghost"
          size="sm"
          isIconOnly
          className="conversation-back"
          aria-label="Back to chats"
          onPress={() => setActiveConversationId(null)}
        >
          <ChevronLeft aria-hidden />
        </Button>
      )}
      {peer ? (
        <>
          <AvatarWithOnlineIndicator isOnline={peer.isOnline}>
            <Avatar className="conversation-avatar">
              <Avatar.Image alt="" src={peer.avatarUrl} />
              <Avatar.Fallback>{peer.initials}</Avatar.Fallback>
            </Avatar>
          </AvatarWithOnlineIndicator>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] leading-tight font-semibold">{peer.name}</p>
            <p className="mt-0.5 text-xs leading-tight text-muted" role="status">
              {!canSend ? "Chat history" : typing && peer.isOnline ? (
                <span className="typing-status">Typing<span aria-hidden="true"><i /><i /><i /></span></span>
              ) : peer.isOnline ? "Online" : "Offline"}
            </p>
          </div>
        </>
      ) : (
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">Your conversations</p>
      )}

      <div className="workspace-tools">
        <ThemePresetPicker />
        <ThemeToggle />
        <Button
          variant="ghost"
          size="sm"
          isIconOnly
          aria-label={soundLabel}
          title={soundLabel}
          onPress={() => setSoundEnabled(!isSoundEnabled)}
        >
          {isSoundEnabled ? <Volume2 aria-hidden /> : <VolumeX aria-hidden />}
        </Button>
        {activeConversationId && isLargeScreen && (
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            aria-label="Close chat"
            title="Close chat"
            onPress={() => setActiveConversationId(null)}
          >
            <X aria-hidden />
          </Button>
        )}
      </div>
    </header>
  );
}
