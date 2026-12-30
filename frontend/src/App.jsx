import { WallpaperProvider } from "./context/wallpaperContext";
import { ThemeProvider } from "./context/themeContext";
import { Navigate, Route, Routes } from "react-router";
import { useAuth } from "@clerk/react";
import PageLoader from "./components/PageLoader";
import { setAuthTokenGetter } from "./lib/axios";
import { useAuthStore } from "./store/useAuthStore";
import { lazy, Suspense, useEffect, useState } from "react";

import { Toaster, ToastBar } from "react-hot-toast";

const ChatPage = lazy(() => import("./pages/ChatPage"));
const AuthPage = lazy(() => import("./pages/AuthPage"));

function App() {
  const { isSignedIn, isLoaded, getToken, userId } = useAuth();

  const authUser = useAuthStore((state) => state.authUser);
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const checkAuth = useAuthStore((state) => state.checkAuth);
  const isCheckingAuth = useAuthStore((state) => state.isCheckingAuth);
  const [clerkTimedOut, setClerkTimedOut] = useState(false);

  useEffect(() => {
    if (isLoaded) return;

    const timer = setTimeout(() => {
      setClerkTimedOut(true);
    }, 10000);

    return () => clearTimeout(timer);
  }, [isLoaded]);

  useEffect(() => {
    if (!isLoaded) return;

    clearAuth();
    setAuthTokenGetter(isSignedIn ? getToken : null, checkAuth);

    if (isSignedIn) checkAuth();
    return () => setAuthTokenGetter(null);
  }, [checkAuth, clearAuth, getToken, isLoaded, isSignedIn, userId]);

  if (!isLoaded && clerkTimedOut) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center bg-background text-foreground">
        <p className="text-base font-medium">Unable to load authentication service.</p>
        <p className="text-sm opacity-75 max-w-md">
          Please check your network connection or disable any strict script/cookie blockers for this site.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!isLoaded || (isSignedIn && (isCheckingAuth || (authUser && authUser.clerkId !== userId)))) return <PageLoader />;

  if (isSignedIn && !authUser) return (
    <main className="min-h-screen grid place-content-center gap-4 text-center bg-background text-foreground">
      <h1>Unable to connect to Vaelith</h1>
      <p>Check your connection and try again.</p>
      <button onClick={checkAuth}>Retry</button>
    </main>
  );

  return (
    <ThemeProvider key={userId} userId={userId}>
      <WallpaperProvider userId={userId}>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={isSignedIn ? <ChatPage /> : <Navigate to={"/auth"} replace />} />
            <Route
              path="/auth"
              element={!isSignedIn ? <AuthPage /> : <Navigate to={"/"} replace />}
            />
            <Route path="*" element={<main className="min-h-screen grid place-content-center gap-4 text-center bg-background text-foreground">
              <h1>Page not found</h1><a href="/">Return to Vaelith</a>
            </main>} />
          </Routes>
        </Suspense>
        <Toaster toastOptions={{ className: "veyra-toast" }}>
          {(toast) => <ToastBar toast={toast.type === "error"
            ? { ...toast, ariaProps: { role: "alert", "aria-live": "assertive" } }
            : toast} />}
        </Toaster>
      </WallpaperProvider>
    </ThemeProvider>
  );
}

export default App;
