import { describe, expect, it } from "vitest";
import { newPayees, paymentContext, payImpersonation } from "./payments";

const site = (name: string, methods: object[], heading = "How to pay") => JSON.stringify({ name: { en: name }, pages: [{ path: "/", sections: [{ type: "pay", heading: { en: heading }, methods }] }] });
const cbe = (account: string, holder = "Selam Coffee") => ({ kind: "cbe", account, holder: { en: holder } });

describe("payment safety", () => {
  it("labels who collects the money, for the AI check", () => {
    expect(paymentContext(site("Selam Coffee", [cbe("1000 123 456")]))).toBe('PAYMENT ACCOUNTS where visitors of the site "Selam Coffee" are asked to send money:\n- cbe: holder "Selam Coffee", account 1000123456');
    expect(paymentContext(JSON.stringify({ name: { en: "x" }, pages: [] }))).toBe("");
  });

  it("blocks a site that collects money under a bank, airline or government name", () => {
    expect(payImpersonation(site("Ethiopian Airlines Bole Ticket Office", [cbe("1000123456", "Abebe K")]))).toBe(true);
    expect(payImpersonation(site("Visa help", [cbe("1000123456")], "DV Lottery 2027 fee"))).toBe(true);
    expect(payImpersonation(site("Shop", [{ kind: "other", name: { en: "Telebirr Merchant" }, account: "0911223344", holder: { en: "Shop" } }]))).toBe(true);
    expect(payImpersonation(site("ቴሌብር ክፍያ", [cbe("1000123456")]))).toBe(true);
  });

  it("lets ordinary businesses take payment, telebirr included", () => {
    expect(payImpersonation(site("Selam Coffee", [cbe("1000123456"), { kind: "telebirr", account: "0911223344", holder: { en: "Selam Coffee" } }]))).toBe(false);
    expect(payImpersonation(site("Bethel Church", [cbe("1000123456", "Bethel Church")], "Give"))).toBe(false);
    // Without a pay section, the name alone is the normal checks' business.
    expect(payImpersonation(JSON.stringify({ name: { en: "Ethiopian Airlines fan club" }, pages: [] }))).toBe(false);
  });

  it("finds a changed or added payee, not a reworded one", () => {
    const live = site("Selam", [cbe("1000 123 456")]);
    expect(newPayees(live, site("Selam!", [cbe("1000123456", "Selam Coffee PLC")]))).toEqual([]);
    expect(newPayees(live, site("Selam", [cbe("1000999999")]))).toEqual([expect.objectContaining({ account: "1000999999" })]);
    expect(newPayees(null, site("Selam", [cbe("1000123456")]))).toHaveLength(1);
  });
});

describe("payee change alert", () => {
  it("names the new account without showing all of it, in both languages", async () => {
    const { payeeAlertText } = await import("./payee-alert");
    const t = payeeAlertText("https://selam.gojoline.site", [{ kind: "cbe", name: "", holder: "Selam", account: "1000999999" }]);
    expect(t.en[0]).toBe("The payment account on your site https://selam.gojoline.site changed to: cbe ···9999.");
    expect(t.am[0]).toContain("cbe ···9999");
  });
});
