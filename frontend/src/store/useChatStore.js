import { create } from "zustand";
import { persist } from "zustand/middleware";

import { axiosInstance } from "../lib/axios";
import toast from "react-hot-toast";

let retryableSend;
let conversationRequest = 0;
let historyRequest = 0;

export const useChatStore = create(
  persist(
    (set, get) => ({
      users: [],
      conversations: [],
      messages: [],
      unreadByConversation: {},
      selectedUser: null,
      isConversationsLoading: false,
      isUsersLoading: false,
      isMessagesLoading: false,
      activeConversationId: null,
      searchQuery: "",
      sidebarTab: "chats",
      composerText: "",
      isSoundEnabled: true,
      isSendingMedia: false,

      getUsers: async () => {
        set({ isUsersLoading: true });
        try {
          const res = await axiosInstance.get("/messages/users");
          set((state) => ({
            users: res.data,
            selectedUser:
              state.selectedUser && res.data.some((user) => user._id === state.selectedUser._id)
                ? state.selectedUser
                : null,
          }));
        } catch {
          toast.error("Could not load people. Check your connection and try again.");
        } finally {
          set({ isUsersLoading: false });
        }
      },

      getConversations: async () => {
        const request = ++conversationRequest;
        set({ isConversationsLoading: true });
        try {
          const res = await axiosInstance.get("/messages/conversations");
          if (request === conversationRequest) set({ conversations: res.data });
        } catch {
          toast.error("Could not refresh conversations.", { id: "conversation-refresh" });
        } finally {
          if (request === conversationRequest) set({ isConversationsLoading: false });
        }
      },

      getMessages: async (userId) => {
        if (!userId) return;
        const request = ++historyRequest;
        const existing = new Set(get().messages.map((message) => message._id));
        set({ isMessagesLoading: true });
        try {
          const res = await axiosInstance.get(`/messages/${userId}`);
          if (request !== historyRequest || get().activeConversationId !== userId) return;
          // A socket event or send can finish while history is still in flight.
          const loaded = new Set(res.data.map((message) => message._id));
          const recent = get().messages.filter((message) => !existing.has(message._id) && !loaded.has(message._id));
          set({ messages: [...res.data, ...recent] });
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to load messages");
        } finally {
          if (request === historyRequest) set({ isMessagesLoading: false });
        }
      },

      sendMessage: async (messageData) => {
        const { selectedUser, composerText } = get();
        if (!selectedUser) return false;

        try {
          const file = messageData instanceof FormData ? messageData.get("media") : null;
          const signature = JSON.stringify([selectedUser._id, messageData.text, file?.name, file?.size, file?.lastModified]);
          const key = retryableSend?.signature === signature ? retryableSend.key : crypto.randomUUID();
          retryableSend = { signature, key };
          const res = await axiosInstance.post(`/messages/send/${selectedUser._id}`, messageData, {
            headers: { "Idempotency-Key": key },
          });
          if (retryableSend?.key === key) retryableSend = undefined;
          if (get().activeConversationId === selectedUser._id) {
            set((state) => ({
              messages: state.messages.some((message) => message._id === res.data._id)
                ? state.messages
                : [...state.messages, { ...res.data, justArrived: true }],
              composerText: messageData.text && state.composerText === composerText
                ? ""
                : state.composerText,
            }));
          }
          get().getConversations();
          return true;
        } catch (error) {
          toast.error(error.response?.data?.message || "Failed to send message", { id: "send-message-error" });
          return false;
        }
      },

      applyDeletion: ({ conversationId, messageIds }) => {
        const unread = get().unreadByConversation[conversationId];
        const removed = new Set(messageIds);
        if (unread) {
          set((state) => ({
            unreadByConversation: {
              ...state.unreadByConversation,
              [conversationId]: unread.filter((id) => !removed.has(id)),
            },
          }));
        }
        if (get().activeConversationId === conversationId) {
          set((state) => ({ messages: state.messages.filter((message) => !removed.has(message._id)) }));
          if (get().isMessagesLoading) get().getMessages(conversationId);
        }
        get().getConversations();
      },

      deleteMessages: async (messageIds, scope) => {
        const { data } = await axiosInstance.post("/messages/delete", { messageIds, scope });
        get().applyDeletion(data);
        return data.messageIds.length;
      },

      subscribeToMessages: (socket) => {
        if (!socket) return;
        function receiveMessage(newMessage) {
          const { activeConversationId, messages, unreadByConversation } = get();
          const senderId = newMessage.senderId;
          if (senderId === activeConversationId) {
            if (messages.some((message) => message._id === newMessage._id)) return;
            set({ messages: [...messages, { ...newMessage, justArrived: true }] });
          } else {
            const unread = unreadByConversation[senderId] ?? [];
            if (unread.includes(newMessage._id)) return;
            set({ unreadByConversation: { ...unreadByConversation, [senderId]: [...unread, newMessage._id] } });
          }
          get().getConversations();
        }
        const { applyDeletion } = get();
        function refresh() {
          get().getConversations();
          get().getMessages(get().activeConversationId);
        }
        socket.on("connect", refresh);
        socket.on("messagesDeleted", applyDeletion);
        socket.on("newMessage", receiveMessage);
        return () => {
          socket.off("connect", refresh);
          socket.off("messagesDeleted", applyDeletion);
          socket.off("newMessage", receiveMessage);
          set({ unreadByConversation: {} });
        };
      },

      setSelectedUser: (selectedUser) => set({ selectedUser }),

      setActiveConversationId: (activeConversationId) => {
        set((state) => {
          const unreadByConversation = { ...state.unreadByConversation };
          delete unreadByConversation[activeConversationId];
          return {
            unreadByConversation,
            activeConversationId,
            selectedUser:
              state.users.find((user) => user._id === activeConversationId) ||
              state.conversations.find((user) => user._id === activeConversationId) ||
              null,
            messages: activeConversationId === state.activeConversationId ? state.messages : [],
          };
        });
      },

      setSearchQuery: (searchQuery) => set({ searchQuery }),
      setSidebarTab: (sidebarTab) => set({ sidebarTab }),
      setComposerText: (composerText) => set({ composerText }),
      setSoundEnabled: (isSoundEnabled) => set({ isSoundEnabled }),

      sendTextMessage: async (conversationId) => {
        const messageText = get().composerText.trim();
        if (!conversationId || !messageText) return false;

        return get().sendMessage({ text: messageText });
      },

      sendMediaMessage: async ({ conversationId, file }) => {
        if (!conversationId || !file) return false;

        const formData = new FormData();
        formData.append("media", file);

        set({ isSendingMedia: true });
        try {
          return await get().sendMessage(formData);
        } finally {
          set({ isSendingMedia: false });
        }
      },
    }),
    {
      name: "imessage-storage",
      partialize: (state) => ({ isSoundEnabled: state.isSoundEnabled }),
    },
  ),
);
