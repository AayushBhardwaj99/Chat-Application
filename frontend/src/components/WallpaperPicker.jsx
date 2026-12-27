import { Check } from "lucide-react";
import { useState } from "react";
import { useWallpaper } from "../context/wallpaper";
import { WALLPAPER_SECTIONS, WALLPAPERS } from "../data/wallpapers";

function WallpaperThumb({ wallpaper, selected, onSelect }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <button
      type="button"
      onClick={() => onSelect(wallpaper.id)}
      className="studio-thumb"
      aria-label={wallpaper.label}
      aria-pressed={selected}
    >
      <img
        src={wallpaper.url}
        data-loaded={loaded}
        onLoad={() => setLoaded(true)}
        alt=""
        width={320}
        height={240}
        className="pointer-events-none h-full w-full object-cover select-none"
        loading="lazy"
        decoding="async"
        fetchPriority="low"
        sizes="(max-width: 640px) 45vw, (max-width: 1024px) 30vw, 200px"
        referrerPolicy="no-referrer"
        draggable={false}
      />
      <span className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-black/55 px-2 py-1.5 text-left text-[11px] font-medium leading-tight text-white/95">
        {wallpaper.label}
      </span>
      {selected ? (
        <span className="absolute right-1.5 top-1.5 z-10 flex size-4 items-center justify-center rounded-full bg-white text-[#1a1a1c] shadow-md">
          <Check className="size-3" strokeWidth={3} />
        </span>
      ) : null}
    </button>
  );
}

export function WallpaperPicker() {
  const { wallpaperId, setWallpaperId } = useWallpaper();

  return (
    <div className="studio-gallery">
      {WALLPAPER_SECTIONS.map((section) => (
        <section key={section.id}>
          <h3>{section.title}</h3>
          <div className="studio-grid">
            {WALLPAPERS.filter((w) => w.category === section.id).map((w) => (
              <WallpaperThumb
                key={w.id}
                wallpaper={w}
                selected={wallpaperId === w.id}
                onSelect={setWallpaperId}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
