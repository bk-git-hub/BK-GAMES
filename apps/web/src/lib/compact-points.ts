// A point balance short enough for a wallet badge. Below 100 million it is
// exact (12,345,678); from there it counts in Korean units, rounded down to
// three digits (whole units are all kept) so it never shows more than the
// wallet holds: 1.23억, 45.6조, 1,234억.
const exactFormat = new Intl.NumberFormat("en-US");
const units = [
  { size: BigInt("10000000000000000"), label: "경" },
  { size: BigInt("1000000000000"), label: "조" },
  { size: BigInt("100000000"), label: "억" },
] as const;

export function formatCompactPoints(value: string | number | bigint) {
  if (typeof value === "number" && !Number.isFinite(value)) {
    return exactFormat.format(value);
  }

  const amount = BigInt(typeof value === "number" ? Math.trunc(value) : value);
  const negative = amount < BigInt(0);
  const size = negative ? -amount : amount;
  const unit = units.find((candidate) => size >= candidate.size);

  if (!unit) {
    return exactFormat.format(amount);
  }

  const whole = size / unit.size;
  const decimals = Math.max(0, 3 - whole.toString().length);
  const scale = BigInt(10) ** BigInt(decimals);
  const scaled = (size * scale) / unit.size;
  const fraction = (scaled % scale)
    .toString()
    .padStart(decimals, "0")
    .replace(/0+$/, "");
  const text = `${exactFormat.format(whole)}${fraction ? `.${fraction}` : ""}`;

  return `${negative ? "-" : ""}${text}${unit.label}`;
}
