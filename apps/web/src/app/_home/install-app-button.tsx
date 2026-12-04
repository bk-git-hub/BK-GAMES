"use client";

import { useEffect, useState } from "react";
import { Download, Share } from "lucide-react";

// Chromium's install prompt event; not in the DOM typings.
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type InstallOption = "none" | "prompt" | "ios";

// Offers to install the app on the home screen. Chromium browsers get a
// button that opens their install prompt; iPhone and iPad Safari, which have
// no prompt, get the Share-menu steps. Nothing shows once the app runs
// installed.
export function InstallAppButton() {
  const [installPrompt, setInstallPrompt] =
    useState<InstallPromptEvent | null>(null);
  const [showIosSteps, setShowIosSteps] = useState(false);

  useEffect(() => {
    let isActive = true;
    const handleBeforeInstallPrompt = (event: Event) => {
      // Keep the browser's own banner away; the button opens the prompt.
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstallPrompt(null);
      setShowIosSteps(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);

    Promise.resolve()
      .then(() => isIosSafari() && !isRunningInstalled())
      .then((shouldShow) => {
        if (isActive) {
          setShowIosSteps(shouldShow);
        }
      })
      .catch(() => undefined);

    return () => {
      isActive = false;
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt,
      );
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  const option: InstallOption = installPrompt
    ? "prompt"
    : showIosSteps
      ? "ios"
      : "none";

  if (option === "none") {
    return null;
  }

  if (option === "ios") {
    return (
      <p className="flex max-w-64 items-start gap-2 rounded-md border border-[#111827] bg-[#fff8ed] px-3 py-2 text-xs leading-5 font-bold text-[#0b3b73]">
        <Share aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        Install: tap Share, then Add to Home Screen.
      </p>
    );
  }

  const handleInstall = async () => {
    const prompt = installPrompt;

    if (!prompt) {
      return;
    }

    // The event can prompt only once.
    setInstallPrompt(null);

    try {
      await prompt.prompt();
      await prompt.userChoice;
    } catch {
      // The browser refused to prompt; its own install menu still works.
    }
  };

  return (
    <button
      type="button"
      onClick={() => {
        void handleInstall();
      }}
      className="inline-flex h-11 items-center justify-center gap-2 rounded-md border border-[#071c3f] bg-[#0b3b73] px-5 text-sm font-black tracking-normal text-white uppercase shadow-[0_5px_0_#071c3f] transition hover:-translate-y-0.5 hover:bg-[#c8272e] hover:shadow-[0_6px_0_#7d161b]"
    >
      <Download aria-hidden="true" className="size-4" />
      Install app
    </button>
  );
}

function isIosSafari() {
  const { maxTouchPoints, userAgent } = navigator;
  const isIos =
    /iPhone|iPad|iPod/.test(userAgent) ||
    // iPadOS reports a Mac user agent.
    (/Macintosh/.test(userAgent) && maxTouchPoints > 1);

  // Other iOS browsers put Add to Home Screen in menus of their own, so the
  // steps are shown in Safari only.
  return (
    isIos && /Safari/.test(userAgent) && !/CriOS|FxiOS|EdgiOS/.test(userAgent)
  );
}

function isRunningInstalled() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}
