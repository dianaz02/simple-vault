import { describe, expect, it } from "vitest";
import { formatBaseUnits, parseAmountToBaseUnits } from "./lib/amount";
import { previewDepositShares, previewWithdrawTokens } from "./lib/math";
import { humanizeError } from "./lib/errors";

describe("week 14 web math, amounts and errors", () => {
  it("parses and formats amounts without float precision bugs", () => {
    const parsed = parseAmountToBaseUnits("100.5", 6);
    expect(parsed).toBe(100_500_000n);
    expect(formatBaseUnits(parsed!, 6)).toBe("100.5");
  });

  it("calculates deposit shares and withdraw tokens", () => {
    expect(previewDepositShares(100_500_000n, 0n, 0n)).toBe(100_500_000n);
    expect(previewWithdrawTokens(40_250_000n, 200_000_000n, 200_000_000n)).toBe(40_250_000n);
    expect(previewDepositShares(1n, 10_000_000n, 1_000_000n)).toBe(0n);
  });

  it("maps contract errors to readable Russian messages", () => {
    expect(humanizeError(new Error("InMarket"))).toContain("рынке");
    expect(humanizeError(new Error("ZeroAmount"))).toContain("больше нуля");
  });
});