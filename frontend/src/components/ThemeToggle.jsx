import { Button } from "@heroui/react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "../context/theme";

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";

  return (
    <Button
      size="sm"
      variant="ghost"
      isIconOnly
      aria-label={label}
      title={label}
      onPress={toggleTheme}
    >
      {theme === "dark" ? <Moon aria-hidden /> : <Sun aria-hidden />}
    </Button>
  );
}
