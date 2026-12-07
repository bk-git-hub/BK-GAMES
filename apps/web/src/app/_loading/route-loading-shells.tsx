import styles from "./route-loading-shells.module.css";

type BrandLoadingShellProps = {
  // The page being opened, shown under the logo ("Loading BK BMX").
  label?: string;
};

// The italic BK of the app icon (public/icons/icon-512.png) on the icon's
// 512-unit grid, traced from Inter Display Black Italic.
const BK_PATH =
  "M75.5 300H160.5C199.1 300 224 280.3 228.5 252.7C232.9 226.1 217.4 208.3 194.6 206.5V206.3C215.8 202.4 233.2 188.7 236.3 169.5C240.8 142.1 221.4 122 180.8 122H104.8ZM129.8 262.7 135.7 227.6H162C174 227.6 180.6 234.5 178.9 245.2C177.1 255.8 168.2 262.7 156.1 262.7ZM141.5 192.5 147 159.3H170.3C181.3 159.3 187.3 165.8 185.6 175.9C183.9 185.9 175.8 192.5 164.8 192.5ZM229.6 300H279.3L286.1 258.7L314 230.2L344.4 300H398.4L349.8 198.5L424.5 122H365.2L322.2 167.8C313.7 176.8 305.2 185.8 296.7 194.9L302.4 160.2L308.8 122H259.1Z";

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
        <p className="mt-7 inline-flex items-end gap-2">
          <span className="text-3xl leading-none font-black tracking-normal italic">
            BK
          </span>
          <span className="pb-0.5 text-sm font-black tracking-normal uppercase">
            Games
          </span>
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

// The app icon: navy tile, cream BK over a red offset shadow, yellow bar.
function BrandMark({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      focusable="false"
      viewBox="0 0 512 512"
    >
      <rect fill="#0b3b73" height="512" rx="112" width="512" />
      <path d={BK_PATH} fill="#c8272e" transform="translate(12 12)" />
      <path d={BK_PATH} fill="#fff8ed" />
      <rect fill="#f5c95f" height="30" rx="15" width="288" x="112" y="338" />
    </svg>
  );
}
