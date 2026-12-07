"use client";

import { useEffect, useId, useState } from "react";
import { Download, Share } from "lucide-react";

// Chromium's install prompt event; not in the DOM typings.
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type InstallOption = "none" | "prompt" | "ios";

// Offers to install the app on the home screen, as a compact button for the
// lobby's top bar. Chromium browsers get a button that opens their install
// prompt; iPhone and iPad Safari, which have no prompt, get a button that
// shows the Share-menu steps. Nothing shows once the app runs installed.
export function InstallAppButton() {
  const [installPrompt, setInstallPrompt] =
    useState<InstallPromptEvent | null>(null);
  const [showIosSteps, setShowIosSteps] = useState(false);
  const [isIosStepsOpen, setIsIosStepsOpen] = useState(false);
  const iosStepsId = useId();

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
      <div
        className="relative"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setIsIosStepsOpen(false);
          }
        }}
      >
        <button
          type="button"
          aria-controls={iosStepsId}
          aria-expanded={isIosStepsOpen}
          onClick={() => {
            setIsIosStepsOpen((isOpen) => !isOpen);
          }}
          className={`${barButtonClass} bg-[#fff8ed] text-[#0b3b73] shadow-[3px_3px_0_#0b3b73] hover:bg-white`}
        >
          <Share aria-hidden="true" className="size-4" />
          Install app
        </button>
        <p
          className="absolute top-full right-0 z-30 mt-3 w-64 rounded-xl border-2 border-[#111827] bg-[#fff8ed] p-3 text-sm leading-6 font-medium text-[#111827] shadow-[4px_5px_0_#0b3b73]"
          hidden={!isIosStepsOpen}
          id={iosStepsId}
        >
          In Safari, tap{" "}
          <Share
            aria-hidden="true"
            className="inline size-4 align-[-3px] text-[#0b3b73]"
          />{" "}
          <strong>Share</strong>, then <strong>Add to Home Screen</strong>.
        </p>
      </div>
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
      className={`${barButtonClass} bg-[#0b3b73] text-white shadow-[3px_3px_0_#111827] hover:bg-[#c8272e]`}
    >
      <Download aria-hidden="true" className="size-4" />
      Install app
    </button>
  );
}

const barButtonClass =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg border-2 border-[#111827] px-3.5 text-sm font-bold transition hover:-translate-y-0.5 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#c8272e]";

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
