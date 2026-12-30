import { Component, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.jsx";
import { ClerkProvider } from "@clerk/react";
import { BrowserRouter } from "react-router";

class ErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { console.error("Vaelith render failed"); }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="min-h-screen grid place-content-center gap-4 text-center bg-background text-foreground">
      <h1>Vaelith could not open this page</h1>
      <button onClick={() => window.location.reload()}>Reload Vaelith</button>
    </main>;
  }
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <ErrorBoundary><ClerkProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ClerkProvider></ErrorBoundary>
  </StrictMode>,
);