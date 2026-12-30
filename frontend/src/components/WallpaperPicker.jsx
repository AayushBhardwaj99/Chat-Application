import { Check } from "lucide-react";
import { useState } from "react";
import { useWallpaper } from "../context/wallpaper";
import { WALLPAPERS } from "../data/wallpapers";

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
        src={wallpaper.thumbnail}
        data-loaded={loaded}
        onLoad={() => setLoaded(true)}
        alt=""
        width={384}
        height={216}
        className="pointer-events-none h-full w-full object-cover select-none"
        loading="lazy"
        decoding="async"
        fetchPriority="low"
        referrerPolicy="no-referrer"
        draggable={false}
      />
      <span className="studio-caption">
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
  const { wallpaper, setWallpaperId } = useWallpaper();

  return (
    <section className="studio-gallery">
      <h3>VAELITH ORIGINALS <small aria-live="polite">{wallpaper.label}</small></h3>
      <div className="studio-grid">
        {WALLPAPERS.map((item) => (
          <WallpaperThumb
            key={item.id}
            wallpaper={item}
            selected={wallpaper.id === item.id}
            onSelect={setWallpaperId}
          />
        ))}
      </div>
    </section>
  );
}
