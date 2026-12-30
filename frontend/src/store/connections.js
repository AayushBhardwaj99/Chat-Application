import toast from "react-hot-toast";
import { axiosInstance as api } from "../lib/axios";
import { dismissRequest, notifyRequest } from "../components/connections/RequestToast";

const paths = {
  connected: "/connections",
  incoming: "/connections/requests",
  outgoing: "/connections/requests",
  blocked: "/connections/blocked",
  me: "/connections/me",
};
const emptyPage = () => ({ items: [], next: null, loading: false, ready: false, error: "" });

export function feedback(error, fallback) {
  const status = error.response?.status;
  if (status === 401) return "Please sign in again.";
  if (status === 400) return "Check your input and try again.";
  if (status === 403) return "This action is unavailable.";
  if (status === 404) return "This connection is unavailable.";
  if (status === 409) return "This connection has changed. Check the refreshed list.";
  if (status === 413) return "This attachment is too large.";
  if (status === 415) return "Unsupported attachment format.";
  if (status === 429) {
    const retry = error.response.headers?.["retry-after"];
    return retry && /^\d+$/.test(retry) ? `Try again in ${retry} seconds.` : "Too many attempts. Please try again later.";
  }
  if (status >= 500) return "Service unavailable. Please try again later.";
  return fallback;
}

export function maySend(state, id = state.activeConversationId) {
  const { connected, conversations, permissionsPending, previewsReady, revoking } = state;
  if (!id || state.offline || permissionsPending || !previewsReady || !connected.ready || revoking) return false;
  const preview = conversations.find(item => item._id === id);
  const peer = connected.items.find(item => item.user._id === id);
  if (preview && preview.canSend !== true) return false;
  if (peer) return peer.canSend === true;
  return Boolean(connected.next && preview?.canSend === true);
}

export function selectedProfile(state) {
  const id = state.activeConversationId;
  if (!id) return null;
  if (state.offline || !state.connected.ready || !state.previewsReady) return null;
  const preview = state.conversations.find(item => item._id === id);
  if (preview) return preview;
  return state.connected.items.find(item => item.user._id === id)?.user;
}

const actionMessages = {
  accept: "Connection accepted.", decline: "Request declined.", cancel: "Request cancelled.",
  block: "Connection blocked.", history: "Connection blocked.", remove: "Connection removed.",
  unblock: "Unblocked. A new request is required to connect.",
  rotate: "Vaelith ID regenerated.", preferences: "Privacy preference updated.",
  add: "Connection request sent. Messaging is available after acceptance.",
};

function write(action, row) {
  if (action === "add") return api.post("/connections/requests", { veyraId: row });
  if (action === "rotate") return api.post("/connections/me/rotate", {});
  if (action === "preferences") return api.patch("/connections/me/preferences", { allowConnectionRequests: row });
  if (action === "history") return api.post(`/connections/history/${row.id}/block`, {});
  if (["block", "unblock"].includes(action)) return api.post(`/connections/${row.id}/${action}`, {});
  const prefix = action === "remove" ? "/connections" : "/connections/requests";
  return api.post(`${prefix}/${row.id}/${action}`, { revision: row.revision });
}

export function connectionsSlice(set, get) {
  let generation = 0;
  let refreshId = 0;
  const flights = new Map();
  const actions = new Set();
  let lastRefresh = 0;
  let timer;
  let identityTimer;
  let baseline;
  let announced;
  const seen = new Set();

  function reconcileIncoming(items, more) {
    const keys = new Set(items.map(row => row.id + ":" + row.revision));
    if (announced && !keys.has(announced)) {
      dismissRequest();
      announced = null;
    }
    if (baseline && !more && !get().offline) {
      const fresh = [...keys].find(key => !baseline.has(key));
      if (fresh) {
        announced = fresh;
        const owner = generation;
        notifyRequest(() => {
          if (owner !== generation) return;
          if (window.matchMedia("(width < 768px)").matches) get().setActiveConversationId(null);
          get().setSidebarCollapsed(false);
          get().openTab("incoming");
        });
      }
    }
    baseline = keys;
  }

  function suspend() {
    clearTimeout(timer);
    timer = null;
    refreshId++;
    for (const kind of ["connected", "incoming", "outgoing", "blocked"]) flights.delete(kind);
    get().invalidatePreviews();
    set(state => ({
      permissionsPending: true,
      previewsReady: false,
      conversations: state.conversations.map(row => ({
        ...row, fullName: "Previous conversation", profilePic: "", canSend: false,
      })),
    }));
  }

  function clearIdentity() {
    clearTimeout(identityTimer);
    identityTimer = null;
    flights.delete("me");
    set({ me: emptyPage() });
  }

  function bindConnections(socket) {
    const owner = generation;
    function duplicate(event) {
      if (generation !== owner || get().offline) return true;
      const id = event?.eventId;
      if (!id) return false;
      if (seen.has(id)) return true;
      seen.add(id);
      if (seen.size > 256) seen.delete(seen.values().next().value);
      return false;
    }
    function changed(event) {
      if (duplicate(event) || timer) return;
      suspend();
      timer = setTimeout(() => refresh(true), 140);
    }
    function identityChanged(event) {
      if (duplicate(event) || identityTimer) return;
      clearIdentity();
      if (get().dialog?.action === "me" && !actions.has("me")) {
        set({ me: { ...emptyPage(), loading: true } });
        identityTimer = setTimeout(() => {
          identityTimer = null;
          if (get().dialog?.action === "me" && !actions.has("me")) loadPage("me", false, true);
        }, 120);
      }
    }
    function disconnect() {
      if (generation !== owner) return;
      suspend();
      clearIdentity();
      baseline = undefined;
      dismissRequest();
      set({ offline: true });
    }
    function connect() {
      if (generation !== owner) return;
      set({ offline: false });
      refresh(true);
    }
    socket.on("connections:changed", changed);
    socket.on("connections:identity-changed", identityChanged);
    socket.on("disconnect", disconnect);
    socket.on("connect", connect);
    // A committed write can lose its notification. Recheck visible idle tabs
    // without unmounting the composer on every healthy background read.
    const reconcile = setInterval(() => {
      if (generation !== owner || !socket.connected || globalThis.document?.hidden ||
          get().permissionsPending || flights.size || actions.size || Date.now() - lastRefresh < 30000) return;
      refresh(true, true, true);
    }, 60000);
    if (!socket.connected) disconnect();
    else if (get().offline) connect();
    return () => {
      clearInterval(reconcile);
      socket.off("connections:changed", changed);
      socket.off("connections:identity-changed", identityChanged);
      socket.off("disconnect", disconnect);
      socket.off("connect", connect);
      disconnect();
    };
  }

  function loadPage(kind, more = false, force = false) {
    if (kind === "me" && get().offline) return;
    if (!force && flights.has(kind)) return flights.get(kind);
    const page = get()[kind];
    if (more && !page.next) return;
    const direction = ["incoming", "outgoing"].includes(kind) ? kind : undefined;
    set({ [kind]: { ...(kind === "me" ? emptyPage() : page), loading: true, error: "" } });

    async function read() {
      let after = more ? page.next : undefined;
      const rows = new Map((more ? page.items : []).map(item => [item.id, item]));
      try {
        do {
          const { data } = await api.get(paths[kind], { params: { after, direction } });
          if (flights.get(kind) !== task) return;
          if (kind === "me") {
            set({ me: { ...emptyPage(), ...data, ready: true } });
            return;
          }
          for (const item of data.items) rows.set(item.id, item);
          after = data.next;
          // Retain previously loaded pages when refreshing a long list.
        } while (!more && after && rows.size < (kind === "incoming" ? 100 : page.items.length));
        const items = [...rows.values()];
        if (kind === "incoming") reconcileIncoming(items, more);
        set({ [kind]: { ...emptyPage(), items, ready: true, next: after } });
      } catch (error) {
        if (flights.get(kind) !== task) return;
        const base = more ? page : emptyPage();
        set({ [kind]: { ...base, loading: false, error: feedback(error, "Could not load this view.") } });
      } finally {
        if (flights.get(kind) === task) flights.delete(kind);
      }
    }
    const task = read();
    flights.set(kind, task);
    return task;
  }

  async function refresh(force = false, retryConflict = true, background = false) {
    if (get().offline) return;
    if (!force && (get().permissionsPending || Date.now() - lastRefresh < 800)) return;
    clearTimeout(timer);
    timer = null;
    lastRefresh = Date.now();
    const ticket = ++refreshId;
    const { sidebarTab, connectionTab, dialog } = get();
    if (!background) set({ permissionsPending: true, previewsReady: false });
    const requests = [loadPage("connected", false, force), loadPage("incoming", false, force), get().getConversations()];
    if (sidebarTab === "connections" && connectionTab === "outgoing") requests.push(loadPage("outgoing", false, force));
    if (dialog?.action === "blocked") requests.push(loadPage("blocked", false, force));
    if (dialog?.action === "me" && !actions.has("me") && !identityTimer) requests.push(loadPage("me", false, force));
    await Promise.all(requests);
    if (ticket !== refreshId) return;
    const { activeConversationId: id, connected, conversations } = get();
    const preview = conversations.find(item => item._id === id);
    const peer = connected.items.find(item => item.user._id === id);
    if (retryConflict && preview && connected.ready && (peer || !connected.next)
        && preview.canSend !== Boolean(peer?.canSend)) return refresh(true, false);
    set({ permissionsPending: false });
  }

  function showDialog(action, row) {
    set({ dialog: action ? { action, row } : null, dialogError: "" });
    if (action === "me" || action === "blocked") loadPage(action);
    if (action !== "me") clearIdentity();
  }

  async function perform(action, row) {
    const own = action === "preferences" || action === "rotate";
    const key = own ? "me" : row?.id ?? action;
    if (actions.has(key)) return;
    const account = generation;
    const dialog = get().dialog;
    const revoke = ["remove", "block", "history"].includes(action);
    actions.add(key);
    if (own) clearIdentity();
    set({ busy: [...actions], dialogError: "", ...(revoke && { revoking: true }) });
    try {
      await write(action, row);
      if (generation !== account) return;
      if (own) {
        if (action === "rotate") set({ dialog: { action: "me" } });
      } else {
        if (dialog === get().dialog && dialog) {
          if (action === "unblock") set({ dialog: { action: "blocked" } });
          else showDialog(null);
        }
        await refresh(true);
      }
      if (generation === account) toast.success(actionMessages[action]);
    } catch (error) {
      if (generation !== account) return;
      const status = error.response?.status;
      const message = action === "add" && status === 404
        ? "This Vaelith ID is unavailable. Check the code or try again later."
        : feedback(error, "Could not confirm this action. Check your connection.");
      if (dialog && dialog === get().dialog && (action === "add" || own)) set({ dialogError: message });
      else toast.error(message);
      if (own) {
        set({ me: emptyPage(), dialog: { action: "me" } });
      } else if (action !== "add" || status === 409) {
        if (dialog === get().dialog && dialog) showDialog(null);
        await refresh(true);
      }
    } finally {
      if (generation === account) {
        actions.delete(key);
        set({ busy: [...actions], ...(revoke && { revoking: false }) });
        if (own && get().dialog?.action === "me") await loadPage("me", false, true);
      }
    }
  }

  return {
    connected: emptyPage(), incoming: emptyPage(), outgoing: emptyPage(), blocked: emptyPage(), me: emptyPage(),
    busy: [], dialog: null, dialogError: "", connectionTab: "connected",
    permissionsPending: false, previewsReady: false, revoking: false,
    offline: false, bindConnections, loadPage, refresh, perform, showDialog,
    openTab(connectionTab) {
      set({ sidebarTab: "connections", connectionTab, searchQuery: "" });
      refresh(true);
    },
    invalidateConnections() {
      generation++;
      refreshId++;
      lastRefresh = 0;
      clearTimeout(timer);
      clearTimeout(identityTimer);
      timer = identityTimer = null;
      baseline = announced = undefined;
      seen.clear();
      flights.clear();
      actions.clear();
    },
  };
}
