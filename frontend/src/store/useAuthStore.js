import { create } from "zustand";
import { API_URL, axiosInstance, sessionToken } from "../lib/axios";
import { useChatStore } from "./useChatStore";

let authRequest = 0;

export const useAuthStore = create((set, get) => ({
  authUser: null,
  isCheckingAuth: true,
  onlineUsers: [],
  socket: null,

  checkAuth: async () => {
    const ticket = ++authRequest;
    set({ isCheckingAuth: true });

    try {
      const res = await axiosInstance.get("/auth/check");
      if (ticket !== authRequest) return;
      set({ authUser: res.data });

      await get().connectSocket(res.data);
    } catch {
      if (ticket !== authRequest) return;
      useChatStore.getState().resetChat();
      get().disconnectSocket();
      set({ authUser: null });
    } finally {
      if (ticket === authRequest) set({ isCheckingAuth: false });
    }
  },

  clearAuth: () => {
    authRequest++;
    useChatStore.getState().resetChat();
    set({ authUser: null, isCheckingAuth: false, onlineUsers: [] });
    get().disconnectSocket();
  },

  connectSocket: async (user) => {
    if (!user) return;
    const { io } = await import("socket.io-client");
    if (get().authUser !== user || get().socket?.active) return;

    get().socket?.disconnect();
    const socket = io(API_URL, {
      auth: (done) => sessionToken().then((token) => done({ token })).catch(() => done({})),
    });

    set({ socket });

    socket.on("getOnlineUsers", (userIds) => {
      if (get().socket === socket) set({ onlineUsers: userIds });
    });
    socket.on("disconnect", () => {
      if (get().socket === socket) set({ onlineUsers: [] });
    });
  },

  disconnectSocket: () => {
    const socket = get().socket;
    socket?.disconnect();
    set({ socket: null, onlineUsers: [] });
  },
}));
