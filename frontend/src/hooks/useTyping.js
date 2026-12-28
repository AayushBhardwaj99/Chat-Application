import { useCallback, useEffect, useRef, useState } from "react";
import { useAuthStore } from "../store/useAuthStore";
import { useChatStore } from "../store/useChatStore";
import { maySend } from "../store/connections";

export function useTypingSender(receiverId) {
  const socket = useAuthStore((state) => state.socket);
  const lastSent = useRef(0);
  const timeout = useRef(null);

  const stop = useCallback(() => {
    clearTimeout(timeout.current);
    if (lastSent.current && socket?.connected && maySend(useChatStore.getState(), receiverId)) {
      socket.volatile.emit("typing", { receiverId, active: false });
    }
    lastSent.current = 0;
  }, [socket, receiverId]);

  useEffect(() => stop, [stop]);

  return (active) => {
    if (!active || !socket?.connected || !receiverId || !maySend(useChatStore.getState(), receiverId)) return stop();
    const now = Date.now();
    if (now - lastSent.current > 1200) {
      socket.volatile.emit("typing", { receiverId, active: true });
      lastSent.current = now;
    }
    clearTimeout(timeout.current);
    timeout.current = setTimeout(stop, 2200);
  };
}

export function usePeerTyping(peerId) {
  const socket = useAuthStore((state) => state.socket);
  const [sender, setSender] = useState(null);

  useEffect(() => {
    if (!socket || !peerId) return;
    let timeout;
    function clear() {
      clearTimeout(timeout);
      setSender(null);
    }
    function receive({ senderId, active }) {
      if (senderId !== peerId) return;
      if (!active) return clear();
      setSender(senderId);
      clearTimeout(timeout);
      timeout = setTimeout(clear, 4000);
    }
    socket.on("typing", receive);
    socket.on("disconnect", clear);
    return () => {
      clear();
      socket.off("typing", receive);
      socket.off("disconnect", clear);
    };
  }, [socket, peerId]);

  return Boolean(peerId && sender === peerId);
}
