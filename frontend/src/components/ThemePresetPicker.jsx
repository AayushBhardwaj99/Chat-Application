import { Button, Modal, useOverlayState } from "@heroui/react";
import { Check, Moon, Palette, RotateCcw, Sun } from "lucide-react";
import { useState } from "react";
import { useTheme } from "../context/theme";
import { useWallpaper } from "../context/wallpaper";
import { HERO_UI_THEME_PRESETS } from "../data/herouiThemePresets";
import { CHAT_WALLPAPERS, LOOKS } from "../data/appearance";
import { getWallpaperById } from "../data/wallpapers";
import { WallpaperPicker } from "./WallpaperPicker";
import "../styles/studio.css";

function StudioStyle() {
  const { theme, setTheme, themePreset, setThemePreset } = useTheme();
  const { activeLook, setWallpaperId, chatWallpaper, setChatWallpaper } = useWallpaper();

  function applyLook(look) {
    setTheme(look.theme);
    setThemePreset(look.accent);
    setWallpaperId(look.backdrop);
    setChatWallpaper(look.chat);
  }

  return (
    <>
      <section className="studio-mode">
        <h3>Mode</h3>
        <div className="studio-segments" role="group" aria-label="Appearance mode">
          <button aria-pressed={theme === "light"} onClick={() => setTheme("light")}><Sun /> Light</button>
          <button aria-pressed={theme === "dark"} onClick={() => setTheme("dark")}><Moon /> Dark</button>
        </div>
      </section>
      <section>
        <h3>Accent</h3>
        <div className="studio-swatches">
          {HERO_UI_THEME_PRESETS.map((p) => {
            const selected = themePreset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setThemePreset(p.id)}
                aria-pressed={selected}
                aria-label={p.label}
                title={p.label}
              >
                <span style={{ background: p.swatch }}>
                  {selected && <Check size={14} strokeWidth={3} />}
                </span>
                {p.label}
              </button>
            );
          })}
        </div>
      </section>
      <section>
        <h3>Conversation wallpaper</h3>
        <div className="studio-segments" role="group" aria-label="Conversation wallpaper">
          {CHAT_WALLPAPERS.map((name) => (
            <button key={name} aria-pressed={chatWallpaper === name} onClick={() => setChatWallpaper(name)}>
              {name}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h3>Presets <small>{activeLook?.name ?? "Custom"}</small></h3>
        <div className="studio-grid studio-looks">
          {LOOKS.map((look) => (
            <button key={look.name} aria-pressed={activeLook === look} onClick={() => applyLook(look)}>
              <span style={{ backgroundImage: `url("${getWallpaperById(look.backdrop).url}")` }}>
                <i data-mode={look.theme} style={{ "--sample": HERO_UI_THEME_PRESETS.find((p) => p.id === look.accent).swatch }} />
                {activeLook === look && <Check size={14} />}
              </span>
              {look.name}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}

function BackdropEffects() {
  const { dim, setDim, blur, setBlur } = useWallpaper();
  return (
    <section className="studio-effects">
      <label>Dimming
        <input type="range" min="0" max="80" value={dim} onChange={(e) => setDim(e.target.valueAsNumber)} />
        <output>{dim}%</output>
      </label>
      <label>Blur
        <input type="range" min="0" max="20" value={blur} onChange={(e) => setBlur(e.target.valueAsNumber)} />
        <output>{blur}px</output>
      </label>
    </section>
  );
}

export function ThemePresetPicker() {
  const modal = useOverlayState();
  const [gallery, setGallery] = useState(false);
  const { setTheme, setThemePreset } = useTheme();
  const { setWallpaperId, setChatWallpaper, setDim, setBlur } = useWallpaper();

  function reset() {
    setTheme(window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    setThemePreset("crimson");
    setWallpaperId("crimson-silk");
    setChatWallpaper("Atmospheric");
    setDim(0);
    setBlur(0);
  }

  return (
    <Modal.Root state={modal}>
        <Button variant="ghost" size="sm" isIconOnly aria-label="Appearance Studio" title="Appearance Studio" className="text-foreground">
          <Palette className="size-5" />
        </Button>
      <Modal.Backdrop variant="opaque" className="studio-overlay">
        <Modal.Container size="md" scroll="inside" placement="center" className="studio-container">
          <Modal.Dialog className="appearance-studio">
            <Modal.Header className="studio-header">
              <Modal.Heading>Appearance Studio</Modal.Heading>
              <Modal.CloseTrigger />
              <div className="studio-segments" role="group" aria-label="Studio sections">
                <button aria-pressed={!gallery} onClick={() => setGallery(false)}>Style</button>
                <button aria-pressed={gallery} onClick={() => setGallery(true)}>Backdrops</button>
              </div>
            </Modal.Header>
            <Modal.Body key={String(gallery)} className="studio-body">
              {gallery ? <><BackdropEffects /><WallpaperPicker /></> : <StudioStyle />}
            </Modal.Body>
            <Modal.Footer className="studio-footer">
              <Button size="sm" variant="ghost" onPress={reset}><RotateCcw size={14} /> Reset appearance</Button>
              <Button size="sm" onPress={() => modal.close()}>Done</Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal.Root>
  );
}
