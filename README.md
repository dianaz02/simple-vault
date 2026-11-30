# Simple Vault

Учебный DeFi-vault на Solana (Anchor 0.31.1). Сквозной проект курса, недели 8–15.

## Адреса в Devnet
- **Program ID:** `BP9kacYsYCFNeQrfZ7EWP6TQieeNN5yAoNij28o2Re1Z`
- **Admin:** `HSPACSJKdHegpZkwVJtA9gbeRchn9Wfftd3JQDFyWFy6`
- **token_mint:** `9DnX966hcehbfLEt1a3H6t6ZzLvfBfLf4UcvVWZevYKF`
- **vault_state:** `D8gXvzJWjoFCZ2KGBxwBSUJBA42GexU3jDhQQpSj8AjS`
- **user_card:** `Dud6eKxH2zQiwNFGxPxtrPAC8gytXBXo3y6C6upQAmdW`

## Неделя 8. Каркас vault
- `initialize_vault`: `8CY4vHFHeUmE2e3uZvr5jmCNciJHCkoZ54E1hpkKxCAYUXLzJiYHZQvnGsBGKczsdArjoToncPeUnbggirLURXS`
- `create_user_card`: `3xdg7gkQryyKhyKjHgxf4uKskZxnAvzmxbwyoDXTwrpq93AupPohPAZ3Zz5TFCBd5UUBqmbf5iEQ7jUMAtYqxRBq`

## Неделя 9. Депозит и share-токены
- Депозит 100 токенов -> 100 share-токенов (1:1).
- `deposit` tx: `2AX8TktVwCHMd7CvkHd9XLxWi8qZVrN74UpjZk5159L1xhFBZj9auT1PfukKxKyAE3k6rWibXgUULQdg3eHFPNgk`

## Неделя 10. CPI и вывод из vault
- Вывод `50` share-токенов (`50_000_000`): сожжено `50_000_000` share через `token::burn` и возвращено `50_000_000` базовых токенов из `vault_token_account` через `token::transfer` с подписью PDA `vault_state` (`CpiContext::new_with_signer`).
- Остаток после вывода: `50_000_000` токенов и `50_000_000` share.
- `withdraw` tx: `2JPSCYT9urD5fsAKab7nUDxDTpXFo69kYZqHbbjLi63NYHaqDmNanf2mFMBHQwp5GVzshLTXK9XGSVfpRQTX3CUm`
