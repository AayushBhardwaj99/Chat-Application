import { Moon, Sun } from "lucide-react";
import { useTheme } from "../../context/theme";
import { APP_NAME, AppLogo } from "../AppLogo";

export default function AuthHeader() {
  const { theme, setTheme } = useTheme();

  return (
    <header className="flex items-center justify-between">
      <div className="auth-brand">
        <AppLogo size={48} alt="" />
        {APP_NAME}
        <span>Personal Messaging</span>
      </div>
      <div className="auth-theme" role="group" aria-label="Color theme">
        <button
          type="button"
          aria-label="Light theme"
          aria-pressed={theme === "light"}
          onClick={() => setTheme("light")}
        >
          <Sun aria-hidden />
        </button>
        <button
          type="button"
          aria-label="Dark theme"
          aria-pressed={theme === "dark"}
          onClick={() => setTheme("dark")}
        >
          <Moon aria-hidden />
        </button>
      </div>
    </header>
  );
}
