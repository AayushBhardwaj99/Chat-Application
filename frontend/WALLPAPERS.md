# Vaelith Originals

The nine workspace backdrops in `src/data/wallpapers.js` use the supplied 1600 × 900 WebPs at `public/wallpapers/<id>.webp`. Gallery previews use 384 × 216 WebPs at `public/wallpapers/thumbs/originals/<id>.webp`.

The existing WallpaperProvider stores the selected workspace ID under `chat-wallpaper-id:<userId>`. Unknown or retired IDs fall back to Crimson Silk. Conversation backgrounds use `conversation-wallpaper:<userId>` independently and default to Atmospheric. Mode, accent, dimming and blur keep their own settings.
