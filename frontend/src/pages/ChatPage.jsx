import { useWallpaper } from "../context/wallpaper";
import { useChatStore } from "../store/useChatStore";
import { useAuthStore } from "../store/useAuthStore";
import { useSelectedConversation } from "../hooks/useSelectedConversation";
import { useEffect, useRef, useState } from "react";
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
import "../styles/workspace-light.css";
import "../styles/workspace-responsive.css";
import "../styles/workspace-interactions.css";
import { useWorkspaceViewport } from "../hooks/useWorkspaceViewport";

function WorkspaceBackdrop() {
  const { frameStyle, wallpaper } = useWallpaper();
  const [layers, setLayers] = useState([]);

  // Keep the last image visible while the next selection decodes.
  useEffect(() => {
    let current = true;
    function reveal(url) {
      if (!current) return;
      setLayers((previous) => {
        const last = previous.at(-1);
        return last && last !== url ? [last, url] : [url];
      });
    }
    const image = new Image();
    image.src = wallpaper.url;
    image.decode().then(
      () => reveal(wallpaper.url),
      () => reveal(wallpaper.thumbnail)
    );
    return () => { current = false; };
  }, [wallpaper]);

  return (
    <div aria-hidden className="workspace-backdrop" style={frameStyle}>
      {layers.map((url) => (
        <div
          key={url}
          style={{ backgroundImage: `url("${url}")` }}
          onTransitionEnd={() => setLayers((stack) => stack.at(-1) === url ? [url] : stack)}
        />
      ))}
    </div>
  );
}

function ChatPage() {
  useWorkspaceViewport();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { wallpaper, chatWallpaper } = useWallpaper();

  const getConversations = useChatStore((state) => state.getConversations);
  const getMessages = useChatStore((state) => state.getMessages);
  const getUsers = useChatStore((state) => state.getUsers);
  const subscribeToMessages = useChatStore((state) => state.subscribeToMessages);
  const socket = useAuthStore((state) => state.socket);

  const { activeConversation, activeConversationId, isLargeScreen } = useSelectedConversation();
  const searchRef = useRef(null);
  const toggleSidebar = () => setSidebarCollapsed((collapsed) => !collapsed);

  function startChat() {
    setSidebarCollapsed(false);
    const chat = useChatStore.getState();
    chat.setSidebarTab("users");
    chat.setSearchQuery("");
    if (sidebarCollapsed) requestAnimationFrame(() => searchRef.current?.focus());
    else searchRef.current?.focus();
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
      <WorkspaceBackdrop />
      <div className="workspace-shell" data-sidebar-collapsed={sidebarCollapsed}>
        <ChatSidebar searchRef={searchRef} onStartChat={startChat} />

        <div
          className={`workspace-chat flex-col overflow-hidden ${
            !isLargeScreen && !activeConversationId ? "hidden" : "flex"
          }`}
        >
          {activeConversationId ? (
            <MessageList key={activeConversationId} sidebarCollapsed={sidebarCollapsed} onToggleSidebar={toggleSidebar} />
          ) : (
            <>
              <ChatHeader sidebarCollapsed={sidebarCollapsed} onToggleSidebar={toggleSidebar} />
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
