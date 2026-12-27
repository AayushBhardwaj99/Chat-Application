import { useEffect, useState } from "react";
import { frameStyleFromUrl, getWallpaperById } from "../data/wallpapers";
import { CHAT_WALLPAPERS, LOOKS } from "../data/appearance";
import { useTheme } from "./theme";
import { WallpaperContext } from "./wallpaper";

const STORAGE_KEY = "chat-wallpaper-id";

function readNumber(key, max) {
  const value = Number(localStorage.getItem(key));
  return Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : 0;
}

export function WallpaperProvider({ children, userId }) {
  const { theme, themePreset } = useTheme();
  const suffix = userId ? ":" + userId : "";
  const [wallpaperId, setWallpaperId] = useState(() =>
    getWallpaperById(localStorage.getItem(STORAGE_KEY + suffix) ?? localStorage.getItem(STORAGE_KEY)).id
  );
  const [dim, setDim] = useState(() => readNumber("backdrop-dim" + suffix, 80));
  const [blur, setBlur] = useState(() => readNumber("backdrop-blur" + suffix, 20));
  const [chatWallpaper, setChatWallpaper] = useState(() => {
    const saved = localStorage.getItem("conversation-wallpaper" + suffix);
    return CHAT_WALLPAPERS.includes(saved) ? saved : CHAT_WALLPAPERS[0];
  });

  // Derive the active look so manual changes and the header toggle stay in sync.
  const activeLook = LOOKS.find((look) =>
    look.theme === theme && look.accent === themePreset &&
    look.backdrop === wallpaperId && look.chat === chatWallpaper
  );

  useEffect(() => {
    if (!userId) return;
    localStorage.setItem(STORAGE_KEY + suffix, wallpaperId);
    localStorage.setItem("backdrop-dim" + suffix, dim);
    localStorage.setItem("backdrop-blur" + suffix, blur);
    localStorage.setItem("conversation-wallpaper" + suffix, chatWallpaper);
    localStorage.setItem("appearance-preset" + suffix, activeLook?.name ?? "Custom");
  }, [userId, suffix, wallpaperId, dim, blur, chatWallpaper, activeLook]);

  const wallpaper = getWallpaperById(wallpaperId);
  const frameStyle = {
    ...frameStyleFromUrl(wallpaper.url),
    filter: `brightness(${100 - dim}%) blur(${blur}px)`,
    inset: -blur * 2,
  };

  const value = {
    wallpaperId, setWallpaperId, wallpaper, frameStyle, dim, setDim, blur, setBlur,
    chatWallpaper, setChatWallpaper, activeLook,
  };
  return <WallpaperContext.Provider value={value}>{children}</WallpaperContext.Provider>;
}
