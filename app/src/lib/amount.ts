export function parseAmountToBaseUnits(input: string, decimals: number): bigint | null {
  const cleaned = input.trim().replace(",", ".");
  if (!cleaned || !/^\d+(\.\d+)?$/.test(cleaned)) return null;

  const [wholePart, fracPart = ""] = cleaned.split(".");
  if (fracPart.length > decimals) return null;

  const paddedFrac = fracPart.padEnd(decimals, "0");
  const combined = `${wholePart}${paddedFrac}`.replace(/^0+/, "") || "0";
  return BigInt(combined);
}

export function formatBaseUnits(amount: bigint, decimals: number): string {
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const factor = 10n ** BigInt(decimals);
  const whole = abs / factor;
  const frac = (abs % factor).toString().padStart(decimals, "0").replace(/0+$/, "");
  const formatted = frac ? `${whole.toString()}.${frac}` : whole.toString();
  return negative ? `-${formatted}` : formatted;
}