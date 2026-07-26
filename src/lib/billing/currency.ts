const brlFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function formatCurrency(cents: number): string {
  return brlFormatter.format(cents / 100);
}

export const MAX_MONEY_CENTS = 10_000_000;

export function parseBrlToCents(input: string): number | null {
  const cleaned = input
    .replace(/R\$/gi, "")
    .replace(/[\s\u00a0]/g, "");

  if (!cleaned || cleaned.startsWith("-")) return null;

  let whole: string;
  let fraction: string;

  if (cleaned.includes(",")) {
    const parts = cleaned.split(",");
    if (parts.length !== 2) return null;
    whole = parts[0].replace(/\./g, "");
    fraction = parts[1];
  } else if (cleaned.includes(".")) {
    const parts = cleaned.split(".");
    if (parts.length === 2 && parts[1].length <= 2) {
      [whole, fraction] = parts;
    } else {
      whole = parts.join("");
      fraction = "";
    }
  } else {
    whole = cleaned;
    fraction = "";
  }

  if (!/^\d+$/.test(whole || "0") || !/^\d{0,2}$/.test(fraction)) {
    return null;
  }

  const normalizedFraction = fraction.padEnd(2, "0");
  const cents = Number(whole || "0") * 100 + Number(normalizedFraction || "0");

  return Number.isSafeInteger(cents) && cents <= MAX_MONEY_CENTS
    ? cents
    : null;
}
