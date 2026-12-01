import { wirePhoneMenu } from "@/components/site/phone-menu-behaviour";
import { applyTheme, DARK_QUERY, pageIsDark } from "@/lib/app/theme-client";
import { setAttr } from "./dom";

/** The header: the phone menu closes as it should, and every dark-mode switch works and agrees. */
export function header() {
  document.querySelectorAll<HTMLDetailsElement>("details[data-phone-menu]").forEach((el) => wirePhoneMenu(el));
  const toggles = [...document.querySelectorAll<HTMLButtonElement>("[data-theme-toggle]")];
  const sync = () => {
    const dark = String(pageIsDark());
    for (const b of toggles) setAttr(b, "aria-pressed", dark);
  };
  for (const b of toggles)
    b.addEventListener("click", () => {
      applyTheme(pageIsDark() ? "light" : "dark");
      sync();
    });
  matchMedia(DARK_QUERY).addEventListener("change", sync);
  sync();
}
