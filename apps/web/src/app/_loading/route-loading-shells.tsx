import { BrandMark } from "@/components/brand-mark";

import styles from "./route-loading-shells.module.css";

type BrandLoadingShellProps = {
  // The page being opened, shown under the logo ("Loading BK BMX").
  label?: string;
};

const pulse = "animate-pulse motion-reduce:animate-none";

// What a route shows while it loads: the BK Games icon spinning like a tossed
// coin over the lobby's paper, the wordmark, and the page's name.
export function BrandLoadingShell({ label }: BrandLoadingShellProps) {
  return (
    <main aria-busy="true" className={styles.shell}>
      <div className="flex flex-col items-center">
        <div aria-hidden="true" className={styles.toss}>
          <div className={styles.coin}>
            <BrandMark className={styles.face} />
            <BrandMark className={`${styles.face} ${styles.back}`} />
          </div>
        </div>
        <div aria-hidden="true" className={styles.shadow} />
        <p className="mt-7 text-2xl leading-none font-black tracking-tight">
          <span className="italic">BK</span> Games
        </p>
        <p
          className="mt-3 text-xs font-black tracking-[0.18em] text-[#4b5874] uppercase"
          role="status"
        >
          {label ? `Loading ${label}` : "Loading"}
        </p>
      </div>
    </main>
  );
}

export function AuthLoadingShell() {
  return (
    <LoadingFrame className="bg-[#f7efe2] text-[#111827]">
      <div className="mx-auto grid min-h-screen w-full max-w-[1180px] items-center gap-8 px-5 py-8 lg:grid-cols-[1.05fr_0.95fr] lg:px-10">
        <section className="hidden space-y-6 lg:block">
          <SkeletonBlock className="h-8 w-36 bg-[#0b3b73]/20" />
          <SkeletonBlock className="h-20 w-full max-w-lg bg-[#111827]/20" />
          <SkeletonBlock className="h-5 w-full max-w-xl bg-[#4b5874]/20" />
          <SkeletonBlock className="h-56 w-full bg-[#c8272e]/15" />
        </section>

        <section className="rounded-[1.5rem] border-2 border-[#111827] bg-[#fff8ed] p-6 shadow-[9px_10px_0_#0b3b73] sm:p-8">
          <div className="space-y-4">
            <SkeletonBlock className="h-9 w-44 bg-[#111827]/20" />
            <SkeletonBlock className="h-4 w-64 max-w-full bg-[#4b5874]/20" />
          </div>
          <div className="mt-8 space-y-5">
            <SkeletonField />
            <SkeletonField />
            <SkeletonBlock className="h-12 w-full bg-[#0b3b73]/25" />
          </div>
        </section>
      </div>
    </LoadingFrame>
  );
}

function LoadingFrame({
  children,
  className,
}: {
  children: React.ReactNode;
  className: string;
}) {
  return (
    <main aria-busy="true" className={`min-h-screen ${className}`}>
      <span className="sr-only" role="status">
        Loading page
      </span>
      {children}
    </main>
  );
}

function SkeletonBlock({ className }: { className: string }) {
  return (
    <div aria-hidden="true" className={`${pulse} rounded-xl ${className}`} />
  );
}

function SkeletonField() {
  return (
    <div className="space-y-2">
      <SkeletonBlock className="h-4 w-24 bg-[#4b5874]/20" />
      <SkeletonBlock className="h-12 w-full bg-[#111827]/10" />
    </div>
  );
}
