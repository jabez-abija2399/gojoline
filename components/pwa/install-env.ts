/** The browser's install offer (`beforeinstallprompt`), where the browser has one. */
export interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Running as the installed app (home-screen icon), on Android, desktop or iPhone. */
export function isStandalone(): boolean {
  return matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

/** iPhone/iPad Safari, including iPadOS that reports itself as a Mac with touch. */
export function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

/** An offer caught by the early script in app/[lang]/layout.tsx before the page's code ran (taken once). */
export function takeEarlyPrompt(): InstallPrompt | null {
  const w = window as { __gojoInstall?: InstallPrompt };
  const early = w.__gojoInstall ?? null;
  w.__gojoInstall = undefined;
  return early;
}
