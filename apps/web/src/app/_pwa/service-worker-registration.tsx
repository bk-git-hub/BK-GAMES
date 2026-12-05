"use client";

import { useEffect } from "react";

// Set per build in next.config.ts. A new value makes the browser install a
// fresh worker, which caches that build's pages and drops the old ones.
const buildVersion = process.env.NEXT_PUBLIC_BUILD_VERSION ?? "dev";

// Registers public/sw.js, which makes the app installable and lets every game
// run offline. Production only: in development the worker would serve stale
// copies of files that change on every edit, so any leftover one is removed.
export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) {
      return;
    }

    if (process.env.NODE_ENV !== "production") {
      void navigator.serviceWorker
        .getRegistrations()
        .then((registrations) =>
          Promise.all(
            registrations.map((registration) => registration.unregister()),
          ),
        )
        .catch(() => undefined);
      return;
    }

    const register = () => {
      void navigator.serviceWorker
        .register(`/sw.js?v=${encodeURIComponent(buildVersion)}`, {
          scope: "/",
        })
        .catch(() => undefined);
    };

    // Let the page finish loading before the worker starts its downloads.
    if (document.readyState === "complete") {
      register();
      return;
    }

    window.addEventListener("load", register, { once: true });

    return () => {
      window.removeEventListener("load", register);
    };
  }, []);

  return null;
}
