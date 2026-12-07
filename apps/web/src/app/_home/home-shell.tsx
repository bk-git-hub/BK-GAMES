import type { ReactNode } from "react";
import Link from "next/link";

import { BrandMark } from "@/components/brand-mark";

type HomeShellProps = {
  actions: ReactNode;
  children: ReactNode;
};

// The lobby frame: a slim bar with the brand and the install action over the
// lobby's dotted cream paper.
export function HomeShell({ actions, children }: HomeShellProps) {
  return (
    <main className="relative min-h-screen overflow-hidden bg-[#f7efe2] font-[family-name:var(--font-geist-sans)] text-[#111827]">
      <RetroTexture />
      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[1260px] flex-col gap-5 px-5 pt-4 pb-10 sm:gap-6 sm:px-8 sm:pt-6 lg:px-10">
        <header className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              aria-label="BK Games lobby"
              className="block shrink-0 rounded-[22%] shadow-[3px_3px_0_#c8272e] transition hover:-translate-y-0.5 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#c8272e]"
              href="/"
            >
              <BrandMark className="block size-11" />
            </Link>
            <div className="min-w-0">
              <p className="text-xl leading-none font-black tracking-tight">
                <span className="italic">BK</span> Games
              </p>
              <h1 className="mt-1.5 text-xs leading-none font-bold tracking-[0.16em] text-[#4b5874] uppercase">
                Lobby
              </h1>
            </div>
          </div>

          {actions ? (
            <div className="flex shrink-0 items-center gap-2 empty:hidden">
              {actions}
            </div>
          ) : null}
        </header>

        {children}
      </div>
    </main>
  );
}

function RetroTexture() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 opacity-[0.34]"
      style={{
        backgroundImage:
          "radial-gradient(circle at 1px 1px, rgba(11,59,115,0.22) 1px, transparent 0)",
        backgroundSize: "18px 18px",
      }}
    />
  );
}
