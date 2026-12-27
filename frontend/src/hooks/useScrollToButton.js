import { useLayoutEffect, useRef } from "react";

export default function useScrollToBottom(threadKey, lastItemId) {
  const scrollRef = useRef(null);
  const contentRef = useRef(null);
  const pinned = useRef(true);

  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    const content = contentRef.current;
    if (!scroll || !content) return;

    scroll.scrollTop = scroll.scrollHeight;
    pinned.current = true;
    const updatePinned = () => {
      pinned.current = scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop < 48;
    };
    const observer = new ResizeObserver(() => {
      if (pinned.current) scroll.scrollTop = scroll.scrollHeight;
    });
    observer.observe(content);
    observer.observe(scroll);
    scroll.addEventListener("scroll", updatePinned);
    return () => {
      observer.disconnect();
      scroll.removeEventListener("scroll", updatePinned);
    };
  }, [threadKey]);

  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    if (scroll && pinned.current) scroll.scrollTop = scroll.scrollHeight;
  }, [lastItemId]);

  return [scrollRef, contentRef];
}
