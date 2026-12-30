import { Avatar, Dropdown } from "@heroui/react";
import { Ban, Check, Clock3, Ellipsis, RefreshCw, UserPlus, UsersRound } from "lucide-react";
import { useChatStore } from "../../store/useChatStore";
import { useAuthStore } from "../../store/useAuthStore";
import { getInitials } from "../../hooks/useSelectedConversation";
import { ConversationRow } from "../chat/ConversationRow";

const tabs = { connected: "Connected", incoming: "Incoming", outgoing: "Sent" };
const dates = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function IncomingBadge() {
  const count = useChatStore(state => state.incoming.ready && !state.offline ? state.incoming.items.length : 0);
  return count ? <span className="cn-badge" aria-label={(count > 99 ? "100 or more" : count) + " incoming requests"}>
    {count > 99 ? "99+" : count}
  </span> : null;
}

function Options({ row, connected }) {
  const show = useChatStore(state => state.showDialog);
  return (
    <Dropdown>
      <Dropdown.Trigger className="connection-icon" aria-label={"Actions for " + row.user.fullName}>
        <Ellipsis size={18} />
      </Dropdown.Trigger>
      <Dropdown.Popover placement="bottom end">
        <Dropdown.Menu aria-label="Connection actions" onAction={action => show(action, row)}>
          {connected && <Dropdown.Item id="remove" textValue="Remove connection">Remove connection</Dropdown.Item>}
          <Dropdown.Item id="block" textValue="Block user" variant="danger">Block user</Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

function Request({ row, incoming }) {
  const busy = useChatStore(state => state.busy.includes(row.id));
  const perform = useChatStore(state => state.perform);
  return (
    <article className="request-card">
      <div className="connection-line">
        {incoming ? <Avatar className="size-9 shrink-0">
          <Avatar.Image src={row.user.profilePic} alt="" />
          <Avatar.Fallback>{getInitials(row.user.fullName).slice(0, 2)}</Avatar.Fallback>
        </Avatar> : <Clock3 size={18} aria-hidden />}
        <div className="min-w-0 flex-1">
          <strong className="block truncate">{incoming ? row.user.fullName : "Connection request"}</strong>
          <time dateTime={row.requestedAt}>{dates.format(new Date(row.requestedAt))}</time>
        </div>
        {incoming && <Options row={row} />}
      </div>
      <div className="connection-line">
        {incoming ? <>
          <button className="cn-button" disabled={busy} onClick={() => perform("decline", row)}>Decline</button>
          <button className="cn-button primary" disabled={busy} onClick={() => perform("accept", row)}>Accept</button>
        </> : <>
          <span>Pending</span>
          <button className="cn-button" disabled={busy} onClick={() => perform("cancel", row)}>Cancel request</button>
        </>}
      </div>
    </article>
  );
}

export function PageControls({ kind }) {
  const page = useChatStore(state => state[kind]);
  const load = useChatStore(state => state.loadPage);
  const refresh = useChatStore(state => state.refresh);
  if (page.loading) return <p className="cn-status" role="status">Loading…</p>;
  if (page.error) return <div className="cn-status" role="alert">{page.error}
    <button className="cn-link" onClick={() => kind === "connected" ? refresh(true) : load(kind, Boolean(page.next))}>Retry</button>
  </div>;
  if (page.next) return <button className="cn-link" onClick={() => load(kind, true)}>Load more</button>;
}

function EmptyConnections() {
  const show = useChatStore(state => state.showDialog);
  return (
    <div className="cn-empty">
      <div className="cn-illustration" aria-hidden><UsersRound size={66} strokeWidth={1.15} /><Check size={28} /></div>
      <h2>Great conversations start with a connection.</h2>
      <p>Share your Vaelith ID or enter a friend's code to connect.</p>
      <button className="cn-button primary" onClick={() => show("add")}><UserPlus size={16} />Add a connection</button>
      <button className="cn-link" onClick={() => show("me")}>My Vaelith ID</button>
    </div>
  );
}

export function ConnectionList({ query }) {
  const kind = useChatStore(state => state.connectionTab);
  const page = useChatStore(state => state[kind]);
  const open = useChatStore(state => state.openTab);
  const select = useChatStore(state => state.setActiveConversationId);
  const active = useChatStore(state => state.activeConversationId);
  const refresh = useChatStore(state => state.refresh);
  const online = useAuthStore(state => state.onlineUsers);
  const connected = kind === "connected";
  const rows = connected ? page.items.filter(row => row.user.fullName.toLowerCase().includes(query)) : page.items;
  return (
    <>
      <div className="cn-tabs" role="group" aria-label="Connections">
        {Object.entries(tabs).map(([key, label]) =>
          <button key={key} aria-pressed={kind === key} onClick={() => open(key)}>
            {label}{key === "incoming" && <IncomingBadge />}
          </button>)}
      </div>
      <div key={kind} className="workspace-contacts cn-list" aria-busy={page.loading}>
        {connected && query && page.next && <p className="cn-status">Searching loaded connections</p>}
        {rows.map(row => connected ?
          <div className="connection-line cn-peer" key={row.id}>
            <ConversationRow user={row.user} isOnline={online.includes(row.user._id)}
              selected={active === row.user._id} onSelect={() => select(row.user._id)} />
            <Options row={row} connected />
          </div> : <Request key={row.id} row={row} incoming={kind === "incoming"} />)}
        {page.ready && !page.loading && !page.error && !rows.length && (
          connected && !query ? <EmptyConnections /> :
            <p className="cn-status" role="status">{connected ? "No matches found." :
              kind === "incoming" ? "No incoming requests." : "No pending requests."}</p>
        )}
        <PageControls kind={kind} />
      </div>
      <button className="cn-refresh" disabled={page.loading} onClick={() => refresh(true)}>
        <RefreshCw size={13} /> Refresh
      </button>
    </>
  );
}

export function ConnectionNotice({ peer }) {
  const offline = useChatStore(state => state.offline);
  const show = useChatStore(state => state.showDialog);
  const pending = useChatStore(state => state.permissionsPending || state.revoking);
  const history = useChatStore(state => state.conversations.some(user => user._id === peer));
  const relationship = useChatStore(state => state.connected.items.find(row => row.user._id === peer));
  const failed = useChatStore(state => !state.previewsReady || !!state.connected.error);
  const refresh = useChatStore(state => state.refresh);
  return (
    <footer className="cn-notice">
      <span role="status">{offline ? "Reconnecting…" : pending ? "Checking connection…" : failed ? "Could not verify connection." : "A connection is required to continue chatting."}</span>
      {!pending && (failed ? <button onClick={() => refresh(true)}>Retry</button> : <>
        <button onClick={() => show("add")}>Add a connection</button>
        {history && <button aria-label="Block user" onClick={() => relationship ? show("block", relationship) : show("history", { id: peer })}><Ban size={16} /></button>}
      </>)}
    </footer>
  );
}
