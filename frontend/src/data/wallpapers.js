// The first entry is also the fallback for retired desktop wallpaper IDs.
export const WALLPAPERS = [
  wallpaper("crimson-silk", "Crimson Silk"),
  wallpaper("midnight-sapphire", "Midnight Sapphire"),
  wallpaper("amethyst-aurora", "Amethyst Aurora"),
  wallpaper("emerald-mist", "Emerald Mist"),
  wallpaper("golden-hour", "Golden Hour"),
  wallpaper("rose-quartz", "Rose Quartz"),
  wallpaper("obsidian", "Obsidian"),
  wallpaper("ocean-glass", "Ocean Glass"),
  wallpaper("porcelain", "Porcelain"),
];

function wallpaper(id, label) {
  return {
    id,
    label,
    url: `/wallpapers/${id}.webp`,
    thumbnail: `/wallpapers/thumbs/originals/${id}.webp`,
  };
}

export function frameStyleFromUrl(url) {
  return {
    backgroundImage: `url("${url}")`,
    backgroundSize: "cover",
    backgroundPosition: "center",
  };
}

export function getWallpaperById(id) {
  return WALLPAPERS.find((w) => w.id === id) ?? WALLPAPERS[0];
}
