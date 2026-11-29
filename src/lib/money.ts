// Approximate rates, only used to compare prices across currencies (budget filter,
// price floor). Shops' own prices are always what we display.
const PER_USD: Record<string, number> = {
  USD: 1, GBP: 0.79, EUR: 0.92, CAD: 1.38, AUD: 1.52, NZD: 1.66, CHF: 0.88, SEK: 10.6, NOK: 10.8, DKK: 6.9,
  JPY: 150, INR: 84, HKD: 7.8, SGD: 1.34, ZAR: 18.2, MXN: 18.5, BRL: 5.4, PLN: 4, CZK: 23, KRW: 1380, AED: 3.67,
};

export function toCurrency(amount: number, from: string | null, to: string): number | null {
  const a = PER_USD[(from ?? "").toUpperCase()];
  const b = PER_USD[to.toUpperCase()];
  if (!a || !b) return null;
  return (amount / a) * b;
}

export function guessCurrency(domain: string): string | null {
  if (/\.co\.uk$|\.uk$/.test(domain)) return "GBP";
  if (/\.com\.au$|\.au$/.test(domain)) return "AUD";
  if (/\.ca$/.test(domain)) return "CAD";
  if (/\.co\.nz$|\.nz$/.test(domain)) return "NZD";
  if (/\.(de|fr|it|es|nl|ie|at|be|fi|pt|gr)$/.test(domain)) return "EUR";
  if (/\.(com|us|co|shop|store)$/.test(domain)) return "USD";
  return null;
}

const SYMBOL: Record<string, string> = { USD: "$", GBP: "£", EUR: "€", CAD: "CA$", AUD: "A$", NZD: "NZ$", JPY: "¥", INR: "₹" };

export function formatPrice(amount: number, currency: string | null) {
  const c = (currency ?? "").toUpperCase();
  const whole = Math.abs(amount - Math.round(amount)) < 0.005;
  const n = amount.toLocaleString("en", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
  if (SYMBOL[c]) return `${SYMBOL[c]}${n}`;
  return c ? `${n} ${c}` : n;
}

export function currencyForLocale(locale: string): string {
  const region = (locale.split("-")[1] ?? "").toUpperCase();
  const map: Record<string, string> = {
    GB: "GBP", UK: "GBP", US: "USD", CA: "CAD", AU: "AUD", NZ: "NZD", IE: "EUR", DE: "EUR", FR: "EUR", ES: "EUR", IT: "EUR",
    NL: "EUR", BE: "EUR", AT: "EUR", FI: "EUR", PT: "EUR", CH: "CHF", SE: "SEK", NO: "NOK", DK: "DKK", JP: "JPY", IN: "INR",
  };
  if (map[region]) return map[region];
  if (/^(de|fr|es|it|nl|fi|pt)/.test(locale)) return "EUR";
  return "USD";
}

export const currencySymbol = (c: string) => SYMBOL[c] ?? `${c} `;
