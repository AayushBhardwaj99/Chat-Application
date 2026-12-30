import { UserButton } from "@clerk/react";
import { Plus, Search, ShieldCheck, X } from "lucide-react";
import { ConnectionList, IncomingBadge } from "../connections/ConnectionList";
import { useSelectedConversation } from "../../hooks/useSelectedConversation";
import { useAuthStore } from "../../store/useAuthStore";
import { useChatStore } from "../../store/useChatStore";
import { APP_NAME, AppLogo } from "../AppLogo";
import { ConversationRow } from "./ConversationRow";
import { ThemePresetPicker } from "../ThemePresetPicker";

function ChatSidebar({ searchRef, onStartChat }) {
  const sidebarTab = useChatStore((state) => state.sidebarTab);
  const setSidebarTab = useChatStore((state) => state.setSidebarTab);
  const searchQuery = useChatStore((state) => state.searchQuery);
  const setSearchQuery = useChatStore((state) => state.setSearchQuery);
  const setActiveConversationId = useChatStore((state) => state.setActiveConversationId);
  const { activeConversationId, isLargeScreen } = useSelectedConversation();
  const authUser = useAuthStore((state) => state.authUser);
  const onlineUsers = useAuthStore((state) => state.onlineUsers);
  const unreadByConversation = useChatStore((state) => state.unreadByConversation);

  const showChats = sidebarTab === "chats";
  const contacts = useChatStore((state) => state.conversations);
  const loading = useChatStore((state) => state.isConversationsLoading);
  const openTab = useChatStore(state => state.openTab);
  const showDialog = useChatStore(state => state.showDialog);
  const connectionTab = useChatStore(state => state.connectionTab);
  const query = searchQuery.trim().toLowerCase();
  const results = contacts.filter((user) => user.fullName.toLowerCase().includes(query));
  const searchLabel = showChats ? "Search conversations" : "Search connections";
  const plusLabel = showChats ? "New chat" : "Add a connection";

  return (
    <aside
      className={`workspace-sidebar flex-col overflow-hidden ${
        !isLargeScreen && activeConversationId ? "hidden" : "flex"
      }`}
    >
      <div className="workspace-brand">
        <AppLogo size={30} alt="" />
        <span>{APP_NAME}</span>
        <button type="button" onClick={showChats ? onStartChat : () => showDialog("add")} aria-label={plusLabel} title={plusLabel}>
          <Plus size={18} aria-hidden />
        </button>
      </div>

      {(showChats || connectionTab === "connected") && <div className="workspace-search">
        <Search size={16} aria-hidden />
        <input
          ref={searchRef}
          placeholder={searchLabel}
          aria-label={searchLabel}
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
        />
        {searchQuery && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setSearchQuery("");
              searchRef.current?.focus();
            }}
          >
            <X size={15} aria-hidden />
          </button>
        )}
      </div>}

      <div className="workspace-switch" role="group" aria-label="Contact list">
        <button type="button" aria-pressed={showChats} onClick={() => setSidebarTab("chats")}>
          Chats
        </button>
        <button type="button" aria-pressed={!showChats} onClick={() => openTab("connected")}>
          Connections <IncomingBadge />
        </button>
      </div>

      {!showChats ? <ConnectionList query={query} /> : <div className="workspace-contacts">
        {results.map((user) => (
          <ConversationRow
            key={user._id}
            user={user}
            preview={user.preview}
            isOnline={user.canSend === true && onlineUsers.includes(user._id)}
            selected={user._id === activeConversationId}
            unread={Boolean(unreadByConversation[user._id]?.length)}
            onSelect={() => setActiveConversationId(user._id)}
          />
        ))}
        {!results.length && (
          <p role="status" className="p-4 text-center text-[13px] text-muted">
            {loading ? "Loading…" : query ? "No matches found." : "No chats yet."}
          </p>
        )}
      </div>}

      <div className="workspace-profile">
        <UserButton appearance={{ elements: { avatarBox: "size-9" } }}>
          <UserButton.MenuItems>
            <UserButton.Action label="My Vaelith ID" labelIcon={<ShieldCheck size={16} />} onClick={() => showDialog("me")} />
          </UserButton.MenuItems>
        </UserButton>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{authUser?.fullName || "My profile"}</p>
          <p className="truncate text-xs text-muted">{authUser?.email}</p>
        </div>
        <button className="connection-icon" aria-label="My Vaelith ID" title="My Vaelith ID" onClick={() => showDialog("me")}><ShieldCheck size={18} /></button>
        {!isLargeScreen && !activeConversationId && <ThemePresetPicker />}
      </div>
    </aside>
  );
}

export default ChatSidebar;
