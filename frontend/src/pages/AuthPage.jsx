import { AuthActionPanel } from "../components/auth/AuthActionPanel";
import AuthHeader from "../components/auth/AuthHeader";
import { AuthHeroPanel } from "../components/auth/AuthHeroPanel";
import "@fontsource-variable/manrope";
import "@fontsource/instrument-serif/latin-400-italic.css";
import "../components/auth/auth.css";

export default function AuthPage() {
  return (
    <div className="auth-page">
      <AuthHeader />
      <main>
        <AuthHeroPanel />
        <AuthActionPanel />
      </main>
    </div>
  );
}
