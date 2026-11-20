const ERROR_MAP: Record<string, string> = {
  ZeroAmount: "Сумма должна быть больше нуля.",
  SharesTooSmall: "Слишком мало: за эту сумму вы получите 0.",
  WithdrawTooSmall: "Вывод слишком мал: за эти shares вы получите 0.",
  VaultEmpty: "В vault пока нет выпущенных shares.",
  InsufficientShares: "Недостаточно shares на вашей карточке.",
  InMarket: "Деньги vault сейчас в рынке (in_market). Внесение и вывод временно закрыты.",
  TokenBNotZero: "На балансе TOKEN_B ещё остались токены.",
  Unauthorized: "Операция доступна только администратору vault.",
  WrongPool: "Некорректный пул или токен пары.",
  PositionAlreadyOpen: "Позиция ликвидности уже открыта.",
  PositionOpen: "Сначала закройте открытую позицию ликвидности.",
  MathOverflow: "Переполнение при расчёте суммы.",
};

export function humanizeError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "Неизвестная ошибка");
  if (raw.includes("User rejected")) return "Подпись транзакции отклонена в кошельке.";
  if (raw.includes("0x1") || raw.toLowerCase().includes("insufficient lamports")) {
    return "Не хватает SOL на комиссию сети devnet.";
  }
  for (const [code, text] of Object.entries(ERROR_MAP)) {
    if (raw.includes(code)) return text;
  }
  return raw;
}