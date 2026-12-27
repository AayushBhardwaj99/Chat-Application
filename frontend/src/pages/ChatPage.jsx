import { useWallpaper } from "../context/wallpaper";
import { useChatStore } from "../store/useChatStore";
import { useAuthStore } from "../store/useAuthStore";
import { useSelectedConversation } from "../hooks/useSelectedConversation";
import { useEffect, useRef } from "react";
import ChatSidebar from "../components/chat/ChatSidebar";
import { ChatHeader } from "../components/chat/ChatHeader";
import { MessageList } from "../components/chat/MessageList";
import { NoConversationPlaceholder } from "../components/chat/NoConversationPlaceholder";
import { ChatComposer } from "../components/chat/ChatComposer";
import "@fontsource-variable/manrope";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "../styles/workspace.css";
import "../styles/conversation.css";
import "../styles/message-actions.css";

function ChatPage() {
  const { frameStyle, wallpaper, chatWallpaper } = useWallpaper();

  const getConversations = useChatStore((state) => state.getConversations);
  const getMessages = useChatStore((state) => state.getMessages);
  const getUsers = useChatStore((state) => state.getUsers);
  const subscribeToMessages = useChatStore((state) => state.subscribeToMessages);
  const socket = useAuthStore((state) => state.socket);

  const { activeConversation, activeConversationId, isLargeScreen } = useSelectedConversation();
  const searchRef = useRef(null);

  function startChat() {
    const chat = useChatStore.getState();
    chat.setSidebarTab("users");
    chat.setSearchQuery("");
    searchRef.current?.focus();
  }

  useEffect(() => {
    getUsers();
    getConversations();
  }, [getConversations, getUsers]);

  useEffect(() => subscribeToMessages(socket), [socket, subscribeToMessages]);

  useEffect(() => {
    if (activeConversationId) getMessages(activeConversationId);
  }, [getMessages, activeConversationId]);

  return (
    <div className="veyra-workspace" data-backdrop={wallpaper.id} data-chat-wallpaper={chatWallpaper}>
      <div aria-hidden className="workspace-backdrop" style={frameStyle} />
      <div className="workspace-shell">
        <ChatSidebar searchRef={searchRef} onStartChat={startChat} />

        <div
          className={`workspace-chat flex-col overflow-hidden ${
            !isLargeScreen && !activeConversationId ? "hidden" : "flex"
          }`}
        >
          {activeConversationId ? (
            <MessageList key={activeConversationId} />
          ) : (
            <>
              <ChatHeader />
              <NoConversationPlaceholder onStartChat={startChat} />
            </>
          )}

          {activeConversation ? <ChatComposer /> : null}
        </div>
      </div>
    </div>
  );
}
export default ChatPage;
