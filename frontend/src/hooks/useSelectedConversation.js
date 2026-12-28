import { useMediaQuery } from "./useMediaQuery";
import { formatMessageTime } from "../lib/utils";
import { useChatStore } from "../store/useChatStore";
import { useAuthStore } from "../store/useAuthStore";
import { maySend, selectedProfile } from "../store/connections";

// John Doe -> JD
export function getInitials(name) {
  return name
    .split(" ")
    .filter(Boolean)
    .map((namePart) => namePart[0])
    .join("");
}

// mapUserToConversation is an adapter — it converts the raw backend shapes (a user document + an array of message documents) into the clean view-model that the chat UI components expect to render.

// Two transformations happen:
// 1. Messages → UI messages
// 2. User → peer

function mapUserToConversation({ user, messages, authUser, onlineUsers }) {
  const mappedMessages = messages.map((message) => ({
    id: message._id,
    role: String(message.senderId) === String(authUser?._id) ? "me" : "them",
    text: message.text || "",
    time: message.createdAt ? formatMessageTime(message.createdAt) : "",
    sentAt: message.createdAt ? new Date(message.createdAt) : null,
    imageUrl: message.image,
    videoUrl: message.video,
    poster: message.poster,
    justArrived: message.justArrived === true,
  }));

  return {
    id: user._id,
    peer: {
      name: user.fullName,
      subtitle: user.email,
      isOnline: onlineUsers.includes(user._id),
      avatarUrl: user.profilePic,
      initials: getInitials(user.fullName),
    },
    messages: mappedMessages,
  };
}

const emptyMessages = [];

export function useSelectedConversation(includeMessages = false) {
  const activeConversationId = useChatStore((state) => state.activeConversationId);
  const profile = useChatStore(selectedProfile);
  const canSend = useChatStore(maySend);
  const messages = useChatStore((state) => includeMessages ? state.messages : emptyMessages);

  const authUser = useAuthStore((state) => state.authUser);
  const onlineUsers = useAuthStore((state) => state.onlineUsers);

  const isLargeScreen = useMediaQuery("(min-width: 768px)");

  const selectedUser = profile ?? (activeConversationId && { _id: activeConversationId, fullName: "Previous conversation" });

  const activeConversation = selectedUser
    ? mapUserToConversation({ user: selectedUser, messages, authUser, onlineUsers: canSend ? onlineUsers : [] })
    : null;

  return {
    canSend,
    activeConversation,
    activeConversationId,
    isLargeScreen,
  };
}
