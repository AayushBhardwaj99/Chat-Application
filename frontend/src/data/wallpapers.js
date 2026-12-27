export const WALLPAPER_SECTIONS = [
  { id: "desktop", title: "Desktop" },
  { id: "abstract", title: "Abstract" },
  { id: "silk", title: "Crimson Silk" },
  { id: "aurora", title: "Aurora" },
  { id: "minimal", title: "Minimal" },
  { id: "nature", title: "Nature" },
];

export const WALLPAPERS = [
  {
    id: "crimson-silk",
    category: "silk",
    label: "Crimson Silk",
    url: "/wallpapers/crimson-silk-backdrop.webp",
  },
  {
    id: "red-shadow",
    category: "minimal",
    label: "Red Shadow",
    url: "/wallpapers/Red-Shadow.png",
  },
  {
    id: "red-forest",
    category: "nature",
    label: "Red Forest",
    url: "/wallpapers/Red-forest.jpg",
  },
  {
    id: "earth-from-moon",
    category: "desktop",
    label: "Earth from Moon",
    url: "/wallpapers/earth-from-moon.jpeg",
  },
  {
    id: "iceberg",
    category: "nature",
    label: "Iceberg",
    url: "/wallpapers/iceberg.jpg",
  },
  {
    id: "spaceship-leaving",
    category: "desktop",
    label: "Spaceship Leaving",
    url: "/wallpapers/spaceship-leaving.jpeg",
  },
  {
    id: "sonoma-horizon",
    category: "desktop",
    label: "Sonoma Horizon",
    url: "/wallpapers/sonoma-horizon.jpg",
  },
  {
    id: "redwoods",
    category: "nature",
    label: "Redwoods",
    url: "/wallpapers/redwoods.jpg",
  },
  {
    id: "utah-evening",
    category: "nature",
    label: "Utah Evening",
    url: "/wallpapers/utah-evening.jpg",
  },
  {
    id: "san-francisco-bay",
    category: "desktop",
    label: "San Francisco Bay",
    url: "/wallpapers/san-francisco-bay.jpg",
  },
  {
    id: "iceland-coast",
    category: "nature",
    label: "Iceland Coast",
    url: "/wallpapers/iceland-coast.jpg",
  },
  {
    id: "new-york-midtown",
    category: "desktop",
    label: "New York Midtown",
    url: "/wallpapers/new-york-midtown.jpg",
  },
  {
    id: "macos-graphic",
    category: "abstract",
    label: "macOS Graphic",
    url: "/wallpapers/macos-graphic.jpg",
  },
  {
    id: "radial-yellow",
    category: "minimal",
    label: "Radial Yellow",
    url: "/wallpapers/radial-yellow.jpg",
  },
  {
    id: "radial-purple",
    category: "aurora",
    label: "Radial Purple",
    url: "/wallpapers/radial-purple.jpg",
  },
  {
    id: "radial-green",
    category: "aurora",
    label: "Radial Green",
    url: "/wallpapers/radial-green.jpg",
  },
  {
    id: "radial-blue",
    category: "aurora",
    label: "Radial Blue",
    url: "/wallpapers/radial-blue.jpg",
  },
  {
    id: "ventura-light",
    category: "abstract",
    label: "Ventura",
    url: "/wallpapers/ventura-light.jpg",
  },
  {
    id: "ventura-dark",
    category: "abstract",
    label: "Ventura Dark",
    url: "/wallpapers/ventura-dark.jpg",
  },
];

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
