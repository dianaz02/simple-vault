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