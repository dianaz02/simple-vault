export function previewDepositShares(
  amountIn: bigint,
  totalTokens: bigint,
  totalShares: bigint
): bigint {
  if (amountIn <= 0n) return 0n;
  if (totalShares === 0n || totalTokens === 0n) return amountIn;
  return (amountIn * totalShares) / totalTokens;
}

export function previewWithdrawTokens(
  sharesIn: bigint,
  totalTokens: bigint,
  totalShares: bigint
): bigint {
  if (sharesIn <= 0n || totalShares === 0n || totalTokens === 0n) return 0n;
  return (sharesIn * totalTokens) / totalShares;
}

export function sharePriceScaled(
  totalTokens: bigint,
  totalShares: bigint,
  scale: bigint = 1_000_000n
): bigint {
  if (totalShares === 0n || totalTokens === 0n) return scale;
  return (totalTokens * scale) / totalShares;
}