# Simple Vault

Учебный DeFi-vault на Solana (Anchor 0.31.1). Сквозной проект курса, недели 8–15.

## Адреса в Devnet

* **Program ID:** `BP9kacYsYCFNeQrFZ7EWP6TQiEeNN5yaONij28o2Re1Z`
* **Admin:** `HSPACSJKdHegpZkwVJtA9gheRchn9Wfftd3JQDFyWFy6`
* **token_mint:** `9DnX966hcehbfLEtt1a3H6t6ZzLvf8Flf4UcvVWZevYKF`
* **vault_state:** `D8gXvZJJwjoFC72KGBxwBSUTBA42GrxU3jdHQpSj8Aj5`
* **user_card:** `DudGeKxH2zQiWNFCxPxtrPAC8gytXBXo3y6C6upQAmdW`
* **tUSDC mint (6 decimals):** `5ZFd1Vovc58nXLkRPLeNhoMK6rjt97TR8TVHNb6yZxPM`
* **tSOL mint (6 decimals):** `4LDp9VmxQ8yTVBLyKYHyQjoQ6Cfdfs59vpXz3hLT7TYk`

## Неделя 8. Каркас vault

* `initialize_vault`: `8CY4VHFHeUmE2e3uZvr5jmCNciJHCKoZ54E1hpkKxCAYUXLzJiYHZQvnGsBGKczdArjoToncPeUnbggirLURXS`
* `create_user_card`: `3xdg7gkQryyKhyKjilgxf4uksKzxnAvzmxhwycDXTwrpq93AupPohPAZ3Zz5TFCDd5UUBqmbf5IEQ7JUMALYqxRBq`

## Неделя 9. Депозит и share-токены

* Депозит 100 токенов -> 100 share-токенов (1:1).
* `deposit tx`: `2AXBTktVwCHMd7Cvkhd9XLxWi8qZVrN74UpjZk5159L1xhFBZj9auT1PfukkXKyAE3k6rWibXgUULQdg3eHFPMgk`

## Неделя 10. CPI и вывод из vault

* Вывод 50 share-токенов (`50_000_000`): сожжено `50_000_000` share через `token::burn` и возвращено `50_000_000` базовых токенов из `vault_token_account` через `token::transfer` с подписью PDA `vault_state` (`CpiContext::new_with_signer`).
* Остаток после вывода: `50_000_000` токенов и `50_000_000` share.
* `withdraw tx`: `2JPSCYT9urD5fsAKaB7nUDxDtpXF069kYZqHbbjLi63NYHaqUmNanf2mFMBHQwp56GVzhLTxKX9GSVfpRQtX3CUm`

## Неделя 11. Свои SPL-токены и CLMM-пул Raydium (Devnet)

* Созданы тестовые SPL-токены (`6` decimals) и заминчены на кошелёк (`payer-keypair.json`):
  * `tUSDC`: `5ZFd1Vovc58nXLkRPLeNhoMK6rjt97TR8TVHNb6yZxPM`
  * `tSOL`: `4LDp9VmxQ8yTVBLyKYHyQjoQ6Cfdfs59vpXz3hLT7TYk`
* Через `@raydium-io/raydium-sdk-v2` и программу Raydium CLMM (`DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH`, конфиг `CD4aJtX11cqTCAc83nxSPkkh5JW2yjD6uwHeovjqQ1qu`) инициализирован пул на Devnet (`devnet-pool.json` добавлен в `.gitignore`).
* **Pool ID:** `ENubeymJf6vwW1PqufSS3ziJt7pzpEnisiNwH71udPrf`
* `create_pool tx`: `4tmVGmADydPHXjeHRY6AME3EsCrDTmRTjqnXX3Y1szBU6LDkGuo5zuAhdb948Rpgk12dofatVNfGpsegGpB3GiB6`

## Неделя 12: Подключение пары токенов, Swap и режим `in_market`

- **Привязка второго токена пары (`add_pair_token`)**: инициализирует `token_mint_b` (`tSOL`) и PDA-аккаунт `vault_token_account_b` (`seeds = [b"vault_tokens_b", token_mint_b.key()]`), защищая от повторной установки (`PairTokenAlreadySet`) или некорректного пула (`WrongPool`).
- **Свопы через Raydium CLMM (`swap`)**:
  - проверяет права администратора, наличие `token_mint_b` и отсутствие открытой позиции ликвидности (`PositionOpen`);
  - поддерживает передачу `amount_in = u64::MAX` для использования всего баланса активного токен-аккаунта vault (`tUSDC` при `a_to_b = true` или `tSOL` при `a_to_b = false`);
  - переводит vault в состояние `in_market = true` (блокируя обычные `deposit` и `withdraw` на время работы в рынке).
- **Синхронизация баланса (`sync_vault`)**: разрешает выход из `in_market = false` и обновление `total_tokens` только при закрытой позиции (`position_mint == Pubkey::default()`) и нулевом остатке `vault_token_account_b` (`TokenBNotZero`).

---

## Неделя 13: Управление позицией ликвидности (`open_liquidity` / `close_liquidity`)

- **Открытие позиции (`open_liquidity`)**:
  - проверяет права администратора, `liquidity_delta > 0`, корректность диапазона тиков (`tick_lower_index < tick_upper_index`) и отсутствие уже открытой позиции (`PositionAlreadyOpen`);
  - сохраняет `position_mint` в `VaultState` и переводит vault в `in_market = true`.
- **Закрытие позиции (`close_liquidity`)**:
  - проверяет совпадение `position_mint` с сохранённым в `VaultState` (`WrongPool`);
  - сбрасывает `position_mint = Pubkey::default()`;
  - выставляет `in_market = vault_token_account_b.amount > 0` (если на счёте остался `tSOL`, перед `sync_vault` выполняется обратный своп `tSOL -> tUSDC`).

  ## Неделя 14: Web-интерфейс (MVP)

Сайт в папке `app/` (`Vite` + `React`) для работы с `simple_vault` (`BP9kacYsYCFNeQrfZ7EWP6TQieeNN5yAoNij28o2Re1Z`) на Solana Devnet без терминала:

- **Кошелёк (`app/src/lib/wallet.ts`)**: подключение Phantom напрямую через `window.phantom.solana` (в режиме Testnet Mode / Solana Devnet) и тестовый кошелёк в `localStorage` только в режиме `yarn dev`.
- **Состояние Vault и ограничения (`app/src/App.tsx`, `app/src/lib/vault.ts`)**: отображение объёма токенов в vault (`tUSDC` `5ZFd1Vovc58nXLkRPLeNhoMK6rjt97TR8TVHNb6yZxPM`), выпущенных `shares`, цены 1 `share` и режима (`Обычный` / `Деньги в рынке`). При `in_market = true` ввод и вывод отключены с пояснением (операции в пуле Raydium CLMM `ENubeymJf6vwW1PqufSS3ziJt7pzpEnisiNwH71udPrf` и `sync_vault` выполняются скриптами/тестами).
- **Карточка, ввод и вывод (`app/src/lib/math.ts`, `app/src/lib/amount.ts`, `app/src/lib/errors.ts`)**: создание карточки пользователя (`create_user_card`), расчёт `shares` при депозите и `TOKEN_A` при выводе на `bigint` (без `float`), проверка баланса и минимальных сумм, понятные сообщения об ошибках контракта и кошелька.

### Запуск сайта и тестов

```bash
cd app
yarn install
yarn test
yarn dev