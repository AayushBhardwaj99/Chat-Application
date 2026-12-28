import { createElement, useSyncExternalStore } from "react";

export function ClerkProvider({ children }) {
  return children;
}

const token = async () => window.testAccount;
const subscribe = notify => {
  window.addEventListener("test-account", notify);
  return () => window.removeEventListener("test-account", notify);
};

export function useAuth() {
  const userId = useSyncExternalStore(subscribe, () => window.testAccount);
  return { userId, isLoaded: true, isSignedIn: true, getToken: token };
}

export function UserButton() {
  return createElement("span", { "aria-label": "Test profile" }, "●");
}
UserButton.MenuItems = UserButton.Action = () => null;
