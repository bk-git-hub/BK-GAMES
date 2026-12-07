// The app icon (public/icons/icon-512.png) drawn inline: navy tile, cream BK
// over a red offset shadow, yellow bar. Being inline, it needs no download and
// shows at once, offline too.

// The icon's italic BK on its 512-unit grid, traced from Inter Display Black
// Italic.
const BK_PATH =
  "M75.5 300H160.5C199.1 300 224 280.3 228.5 252.7C232.9 226.1 217.4 208.3 194.6 206.5V206.3C215.8 202.4 233.2 188.7 236.3 169.5C240.8 142.1 221.4 122 180.8 122H104.8ZM129.8 262.7 135.7 227.6H162C174 227.6 180.6 234.5 178.9 245.2C177.1 255.8 168.2 262.7 156.1 262.7ZM141.5 192.5 147 159.3H170.3C181.3 159.3 187.3 165.8 185.6 175.9C183.9 185.9 175.8 192.5 164.8 192.5ZM229.6 300H279.3L286.1 258.7L314 230.2L344.4 300H398.4L349.8 198.5L424.5 122H365.2L322.2 167.8C313.7 176.8 305.2 185.8 296.7 194.9L302.4 160.2L308.8 122H259.1Z";

export function BrandMark({ className }: { className?: string }) {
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
