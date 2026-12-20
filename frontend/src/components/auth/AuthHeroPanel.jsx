import { useState } from "react";
import { AuthHeroPattern } from "./AuthHeroPattern";

const heroPanelClassName = [
  "relative flex min-h-[min(320px,42vh)] shrink-0 flex-col overflow-hidden",
  "bg-[#E8E8ED] dark:bg-black",
  "md:w-[44%] md:max-w-xl md:border-r md:border-black/10 dark:md:border-white/10",
  "lg:w-[42%] lg:max-w-none",
].join(" ");

const heroImageClassName = [
  "relative z-10 h-auto max-h-[min(44vh,380px)] w-[min(92%,19rem)]",
  "animate-[auth-float-y_4.5s_ease-in-out_infinite]",
  "object-contain object-center select-none motion-reduce:animate-none",
  "sm:w-[min(88%,21rem)] md:max-h-[min(52vh,440px)] md:w-[min(90%,22rem)]",
].join(" ");

const floatingCueClassName = [
  "pointer-events-none absolute z-20 hidden items-center gap-2 rounded-full",
  "border border-black/10 bg-white/75 px-3 py-1.5 text-[11px] font-medium text-zinc-800 shadow-lg backdrop-blur-md",
  "dark:border-white/12 dark:bg-zinc-900/70 dark:text-zinc-200 sm:flex",
].join(" ");

export function AuthHeroPanel() {
  const [spotlight, setSpotlight] = useState({ x: 50, y: 50, active: false });

  return (
    <section
      className={heroPanelClassName}
      onMouseMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;
        setSpotlight({ x, y, active: true });
      }}
      onMouseLeave={() => setSpotlight((prev) => ({ ...prev, active: false }))}
    >
      <AuthHeroPattern />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-1 transition-opacity duration-300"
        style={{
          opacity: spotlight.active ? 1 : 0,
          background: `radial-gradient(260px circle at ${spotlight.x}% ${spotlight.y}%, rgba(239, 68, 68, 0.14), transparent 70%)`,
        }}
      />

      <div className="relative z-10 flex flex-1 flex-col px-6 pb-6 pt-8 md:px-8 md:pb-8 md:pt-10">
        <div className="text-center md:text-left">
          <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.26em] text-zinc-600 dark:text-[#A1A1AA]">
            Secure gateway
          </p>
          <h2 className="text-balance font-sans text-2xl font-bold leading-tight tracking-tight text-zinc-900 dark:text-white sm:text-[1.75rem]">
            Your circle, always in sync.
          </h2>
          <p className="mx-auto mt-2.5 max-w-[24rem] text-pretty text-xs font-normal leading-relaxed text-zinc-600 dark:text-[#A1A1AA] md:mx-0 md:max-w-none">
            Chats, photos, and reactions stay private and fully encrypted.
          </p>
        </div>

        <div className="relative flex flex-1 items-center justify-center py-6 md:py-4">
          <div
            aria-hidden
            className="pointer-events-none absolute bottom-[12%] h-28 w-28 animate-pulse rounded-full bg-red-600/30 blur-2xl"
          />

          <div className={`${floatingCueClassName} right-2 top-[16%] sm:right-6`}>
            <span className="size-1.5 rounded-full bg-emerald-400" />
            <span>Hey, did you see the update? 🔥</span>
          </div>

          <div className={`${floatingCueClassName} left-2 top-[44%] sm:left-4`}>
            <span>👍 2</span>
            <span className="text-zinc-400 dark:text-zinc-600">·</span>
            <span>🔥 4</span>
          </div>

          <div className={`${floatingCueClassName} bottom-[18%] right-3 sm:right-8`}>
            <span className="flex gap-0.5">
              <span className="size-1 animate-bounce rounded-full bg-zinc-400 [animation-delay:-0.2s]" />
              <span className="size-1 animate-bounce rounded-full bg-zinc-400 [animation-delay:-0.1s]" />
              <span className="size-1 animate-bounce rounded-full bg-zinc-400" />
            </span>
            <span className="text-zinc-600 dark:text-zinc-300">Sarah is typing...</span>
          </div>

          <img
            src="/auth.png"
            alt=""
            width={640}
            height={640}
            className={heroImageClassName}
            draggable={false}
            decoding="async"
          />
        </div>
      </div>
    </section>
  );
}