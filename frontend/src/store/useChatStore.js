import { create } from "zustand";
import { persist } from "zustand/middleware";

import { axiosInstance } from "../lib/axios";
import toast from "react-hot-toast";

import { connectionsSlice, feedback, maySend } from "./connections";

let account = 0;
let retryableSend;
let conversationRequest = 0;
let historyRequest = 0;

export const useChatStore = create(
  persist(
    (set, get) => ({
      ...connectionsSlice(set, get),
      resetChat: () => {
        account++;
        conversationRequest++;
        historyRequest++;
        retryableSend = undefined;
        get().invalidateConnections();
        set({ ...useChatStore.getInitialState(), isSoundEnabled: get().isSoundEnabled });
        toast.remove();
      },
      conversations: [],
      messages: [],
      unreadByConversation: {},
      isConversationsLoading: false,
      isMessagesLoading: false,
      activeConversationId: null,
      searchQuery: "",
      sidebarTab: "chats",
      sidebarCollapsed: false,
      setSidebarCollapsed: sidebarCollapsed => set({ sidebarCollapsed }),
      composerText: "",
      drafts: {},
      isSoundEnabled: true,
      isSendingMedia: false,

      invalidatePreviews: () => {
        conversationRequest++;
        set({ isConversationsLoading: false });
      },
      getConversations: async () => {
        const request = ++conversationRequest;
        set({ isConversationsLoading: true });
        try {
          const res = await axiosInstance.get("/messages/conversations");
          if (request === conversationRequest) set({ conversations: res.data, previewsReady: true });
        } catch {
          if (request !== conversationRequest) return;
          set({ previewsReady: false });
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
          if (request === historyRequest) toast.error(feedback(error, "Failed to load messages"));
        } finally {
          if (request === historyRequest) set({ isMessagesLoading: false });
        }
      },

      sendMessage: async (messageData) => {
        const { activeConversationId: peer, composerText } = get();
        const owner = account;
        if (!maySend(get())) return false;

        try {
          const file = messageData instanceof FormData ? messageData.get("media") : null;
          const signature = JSON.stringify([peer, messageData.text, file?.name, file?.size, file?.lastModified]);
          const key = retryableSend?.signature === signature ? retryableSend.key : crypto.randomUUID();
          retryableSend = { signature, key };
          const res = await axiosInstance.post(`/messages/send/${peer}`, messageData, {
            headers: { "Idempotency-Key": key },
          });
          if (owner !== account) return false;
          if (retryableSend?.key === key) retryableSend = undefined;
          if (get().activeConversationId === peer) {
            set((state) => ({
              messages: state.messages.some((message) => message._id === res.data._id)
                ? state.messages
                : [...state.messages, { ...res.data, justArrived: true }],
              composerText: messageData.text && state.composerText === composerText
                ? ""
                : state.composerText,
            }));
          } else if (messageData.text && get().drafts[peer] === composerText) {
            const drafts = { ...get().drafts };
            delete drafts[peer];
            set({ drafts });
          }
          get().getConversations();
          return true;
        } catch (error) {
          if (owner !== account) return false;
          const status = error.response?.status;
          const deleted = status === 409 && error.response.data?.message === "This message was already deleted.";
          if (deleted || status === 403) retryableSend = undefined;
          if (status === 403) {
            set({ isSendingMedia: false });
            get().refresh(true);
          }
          let message = feedback(error, "Failed to send message.");
          if (status === 403) message = "A connection is required to continue chatting.";
          if (status === 409) message = deleted ? "This message was already deleted." : "Upload in progress. Please wait.";
          toast.error(message, { id: "send-message-error" });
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
        const owner = account;
        const { data } = await axiosInstance.post("/messages/delete", { messageIds, scope });
        if (owner !== account) return;
        get().applyDeletion(data);
        return data.messageIds.length;
      },

      subscribeToMessages: (socket) => {
        if (!socket) return;
        const owner = account;
        function receiveMessage(newMessage) {
          if (owner !== account) return;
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
        const applyDeletion = data => {
          if (owner === account) get().applyDeletion(data);
        };
        const unbind = get().bindConnections(socket);
        function refresh() {
          if (owner !== account) return;
          get().getMessages(get().activeConversationId);
        }
        socket.on("connect", refresh);
        socket.on("messagesDeleted", applyDeletion);
        socket.on("newMessage", receiveMessage);
        return () => {
          unbind();
          socket.off("connect", refresh);
          socket.off("messagesDeleted", applyDeletion);
          socket.off("newMessage", receiveMessage);
          if (owner === account) set({ unreadByConversation: {} });
        };
      },

      setActiveConversationId: (activeConversationId) => {
        set((state) => {
          const unreadByConversation = { ...state.unreadByConversation };
          delete unreadByConversation[activeConversationId];
          const drafts = { ...state.drafts };
          if (state.activeConversationId && state.composerText) drafts[state.activeConversationId] = state.composerText;
          const composerText = drafts[activeConversationId] ?? "";
          delete drafts[activeConversationId];
          return {
            unreadByConversation,
            activeConversationId,
            drafts,
            composerText,
            messages: activeConversationId === state.activeConversationId ? state.messages : [],
          };
        });
      },

      setSearchQuery: (searchQuery) => set({ searchQuery }),
      setSidebarTab: (sidebarTab) => set({ sidebarTab, searchQuery: "" }),
      setComposerText: (composerText) => set({ composerText }),
      setSoundEnabled: (isSoundEnabled) => set({ isSoundEnabled }),

      sendTextMessage: async (conversationId) => {
        const messageText = get().composerText.trim();
        if (conversationId !== get().activeConversationId || !messageText || !maySend(get())) return false;

        return get().sendMessage({ text: messageText });
      },

      sendMediaMessage: async ({ conversationId, file }) => {
        if (conversationId !== get().activeConversationId || !file || !maySend(get()) || get().isSendingMedia) return false;
        const owner = account;

        const formData = new FormData();
        formData.append("media", file);

        set({ isSendingMedia: true });
        try {
          return await get().sendMessage(formData);
        } finally {
          if (owner === account) set({ isSendingMedia: false });
        }
      },
    }),
    {
      name: "imessage-storage",
      partialize: (state) => ({ isSoundEnabled: state.isSoundEnabled }),
    },
  ),
);
