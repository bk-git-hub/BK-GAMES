import type { MetadataRoute } from "next";

// Install metadata for the BK Games app. Once installed, BK Derby, BK
// Underground, BK BMX, and BK Slalom also run offline: the points, races, and
// fights live on the device, and public/sw.js caches the pages and art.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "BK Games",
    short_name: "BK Games",
    description:
      "Free daily points for BK Derby horse racing, BK Underground fight nights, BK BMX races, and BK Slalom snowboard races. No sign-up: your points stay on this device.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f7efe2",
    theme_color: "#0b3b73",
    categories: ["games", "entertainment"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "BK Derby",
        url: "/racing/bk-derby",
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        ],
      },
      {
        name: "BK Underground",
        url: "/underground",
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        ],
      },
      {
        name: "BK BMX",
        url: "/bmx",
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        ],
      },
      {
        name: "BK Slalom",
        url: "/slalom",
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        ],
      },
    ],
  };
}
