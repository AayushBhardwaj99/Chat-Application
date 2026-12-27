import { Avatar } from "@heroui/react";
import { getInitials } from "../../hooks/useSelectedConversation";
import { formatMessageTime } from "../../lib/utils";
import { AvatarWithOnlineIndicator } from "./AvatarWithOnlineIndicator";

function formatPreviewDate(value) {
  const date = new Date(value);
  if (date.toDateString() === new Date().toDateString()) return formatMessageTime(date);
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function ConversationRow({ user, isOnline, selected, onSelect, preview, unread }) {
  const initials = getInitials(user.fullName).slice(0, 2);
  return (
    <button
      type="button"
      onClick={onSelect}
      className="workspace-contact"
      aria-current={selected}
    >
      <AvatarWithOnlineIndicator isOnline={isOnline}>
        <Avatar className="contact-avatar size-10 shrink-0">
          <Avatar.Image alt="" src={user.profilePic} />
          <Avatar.Fallback className="text-sm font-semibold">{initials}</Avatar.Fallback>
        </Avatar>
      </AvatarWithOnlineIndicator>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="flex-1 truncate text-sm font-bold">{user.fullName}</span>
          {unread && <><span className="conversation-unread" aria-hidden="true" /><span className="sr-only">Unread messages</span></>}
          {preview?.createdAt && (
            <time dateTime={preview.createdAt} className="text-[11px] text-muted">
              {formatPreviewDate(preview.createdAt)}
            </time>
          )}
        </span>
        <span className="mt-0.5 block truncate text-[12.5px] text-muted">
          {preview?.text || (isOnline ? "Online" : "Offline")}
        </span>
      </span>
    </button>
  );
}
