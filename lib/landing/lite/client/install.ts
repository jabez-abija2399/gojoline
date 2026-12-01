import { isIos, isStandalone, takeEarlyPrompt, type InstallPrompt } from "@/components/pwa/install-env";
import { markInstallAnswered } from "@/components/pwa/install-memory";
import { setHidden } from "./dom";

/**
 * "Install the app" (components/pwa/install-app.tsx without React): shown only when the browser
 * offers installing, or on iPhone (its two Safari steps in a dialog); hidden once installed.
 */
export function install() {
  const button = document.querySelector<HTMLButtonElement>("button[data-install]");
  const steps = document.querySelector<HTMLDialogElement>("dialog[data-install-steps]");
  if (!button) return;
  let offer: InstallPrompt | null = takeEarlyPrompt();
  const standalone = isStandalone();
  const ios = isIos() && !standalone;
  const show = () => {
    setHidden(button, !((offer && !standalone) || ios));
  };
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    offer = e as InstallPrompt;
    show();
  });
  addEventListener("appinstalled", () => {
    offer = null;
    show();
  });
  button.addEventListener("click", async () => {
    const p = standalone ? null : offer;
    if (!p) {
      if (ios) steps?.showModal();
      return;
    }
    // A prompt can be used once: forget it before it is answered.
    offer = null;
    show();
    await p.prompt();
    await p.userChoice.catch(() => null);
    // Answered here: the install pop-up in the app doesn't ask again.
    markInstallAnswered();
  });
  show();
}
