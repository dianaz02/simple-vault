use anchor_lang::prelude::*;
use anchor_spl::token::{self, Burn, Mint, MintTo, Token, TokenAccount, Transfer};

declare_id!("BP9kacYsYCFNeQrfZ7EWP6TQieeNN5yAoNij28o2Re1Z");

#[program]
pub mod simple_vault {
    use super::*;

    pub fn initialize_vault(ctx: Context<InitializeVault>) -> Result<()> {
        let vault = &mut ctx.accounts.vault_state;
        vault.admin = ctx.accounts.admin.key();
        vault.token_mint = ctx.accounts.token_mint.key();
        vault.vault_token_account = ctx.accounts.vault_token_account.key();
        vault.share_mint = ctx.accounts.share_mint.key();
        vault.token_mint_b = Pubkey::default();
        vault.vault_token_account_b = Pubkey::default();
        vault.position_mint = Pubkey::default();
        vault.total_tokens = 0;
        vault.total_shares = 0;
        vault.in_market = false;
        vault.bump = ctx.bumps.vault_state;
        vault.vault_tokens_bump = ctx.bumps.vault_token_account;
        vault.share_mint_bump = ctx.bumps.share_mint;
        vault.vault_tokens_b_bump = 0;
        Ok(())
    }

    pub fn add_pair_token(ctx: Context<AddPairToken>) -> Result<()> {
        require_keys_eq!(
            ctx.accounts.admin.key(),
            ctx.accounts.vault_state.admin,
            VaultError::Unauthorized
        );
        require_keys_eq!(
            ctx.accounts.vault_state.token_mint_b,
            Pubkey::default(),
            VaultError::PairTokenAlreadySet
        );
        require_keys_neq!(
            ctx.accounts.token_mint_b.key(),
            ctx.accounts.vault_state.token_mint,
            VaultError::WrongPool
        );

        let vault = &mut ctx.accounts.vault_state;
        vault.token_mint_b = ctx.accounts.token_mint_b.key();
        vault.vault_token_account_b = ctx.accounts.vault_token_account_b.key();
        vault.vault_tokens_b_bump = ctx.bumps.vault_token_account_b;
        Ok(())
    }

    pub fn create_user_card(ctx: Context<CreateUserCard>) -> Result<()> {
        let card = &mut ctx.accounts.user_card;
        card.vault = ctx.accounts.vault_state.key();
        card.owner = ctx.accounts.user.key();
        card.deposited = 0;
        card.shares = 0;
        card.bump = ctx.bumps.user_card;
        Ok(())
    }

    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        require!(amount > 0, VaultError::ZeroAmount);
        require!(!ctx.accounts.vault_state.in_market, VaultError::InMarket);

        let total_tokens = ctx.accounts.vault_state.total_tokens;
        let total_shares = ctx.accounts.vault_state.total_shares;

        let shares_to_mint: u64 = if total_shares == 0 || total_tokens == 0 {
            amount
        } else {
            let num = (amount as u128)
                .checked_mul(total_shares as u128)
                .ok_or(VaultError::MathOverflow)?;
            let res = num
                .checked_div(total_tokens as u128)
                .ok_or(VaultError::MathOverflow)?;
            u64::try_from(res).map_err(|_| VaultError::MathOverflow)?
        };

        require!(shares_to_mint > 0, VaultError::SharesTooSmall);

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.user_token_account.to_account_info(),
                    to: ctx.accounts.vault_token_account.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            amount,
        )?;

        let token_mint_key = ctx.accounts.vault_state.token_mint;
        let bump = ctx.accounts.vault_state.bump;
        let signer_seeds: &[&[&[u8]]] = &[&[b"vault", token_mint_key.as_ref(), &[bump]]];

        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                MintTo {
                    mint: ctx.accounts.share_mint.to_account_info(),
                    to: ctx.accounts.user_share_account.to_account_info(),
                    authority: ctx.accounts.vault_state.to_account_info(),
                },
                signer_seeds,
            ),
            shares_to_mint,
        )?;

        let vault = &mut ctx.accounts.vault_state;
        vault.total_tokens = vault
            .total_tokens
            .checked_add(amount)
            .ok_or(VaultError::MathOverflow)?;
        vault.total_shares = vault
            .total_shares
            .checked_add(shares_to_mint)
            .ok_or(VaultError::MathOverflow)?;

        let card = &mut ctx.accounts.user_card;
        card.deposited = card
            .deposited
            .checked_add(amount)
            .ok_or(VaultError::MathOverflow)?;
        card.shares = card
            .shares
            .checked_add(shares_to_mint)
            .ok_or(VaultError::MathOverflow)?;

        Ok(())
    }

    pub fn withdraw(ctx: Context<Withdraw>, shares_amount: u64) -> Result<()> {
        require!(shares_amount > 0, VaultError::ZeroAmount);
        require!(!ctx.accounts.vault_state.in_market, VaultError::InMarket);
        require!(ctx.accounts.vault_state.total_shares > 0, VaultError::VaultEmpty);
        require!(
            ctx.accounts.user_card.shares >= shares_amount,
            VaultError::InsufficientShares
        );

        let total_tokens = ctx.accounts.vault_state.total_tokens;
        let total_shares = ctx.accounts.vault_state.total_shares;

        let num = (shares_amount as u128)
            .checked_mul(total_tokens as u128)
            .ok_or(VaultError::MathOverflow)?;
        let tokens_out_u128 = num
            .checked_div(total_shares as u128)
            .ok_or(VaultError::MathOverflow)?;
        let tokens_out = u64::try_from(tokens_out_u128).map_err(|_| VaultError::MathOverflow)?;

        require!(tokens_out > 0, VaultError::WithdrawTooSmall);

        token::burn(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Burn {
                    mint: ctx.accounts.share_mint.to_account_info(),
                    from: ctx.accounts.user_share_account.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            shares_amount,
        )?;

        let token_mint_key = ctx.accounts.vault_state.token_mint;
        let bump = ctx.accounts.vault_state.bump;
        let signer_seeds: &[&[&[u8]]] = &[&[b"vault", token_mint_key.as_ref(), &[bump]]];

        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.vault_token_account.to_account_info(),
                    to: ctx.accounts.user_token_account.to_account_info(),
                    authority: ctx.accounts.vault_state.to_account_info(),
                },
                signer_seeds,
            ),
            tokens_out,
        )?;

        let vault = &mut ctx.accounts.vault_state;
        vault.total_tokens = vault
            .total_tokens
            .checked_sub(tokens_out)
            .ok_or(VaultError::MathOverflow)?;
        vault.total_shares = vault
            .total_shares
            .checked_sub(shares_amount)
            .ok_or(VaultError::MathOverflow)?;

        let card = &mut ctx.accounts.user_card;
        card.shares = card
            .shares
            .checked_sub(shares_amount)
            .ok_or(VaultError::MathOverflow)?;
        card.deposited = card.deposited.saturating_sub(tokens_out);

        Ok(())
    }

    pub fn swap(
        ctx: Context<Swap>,
        amount_in: u64,
        min_amount_out: u64,
        a_to_b: bool,
    ) -> Result<()> {
        require_keys_eq!(
            ctx.accounts.admin.key(),
            ctx.accounts.vault_state.admin,
            VaultError::Unauthorized
        );
        require_keys_neq!(
            ctx.accounts.vault_state.token_mint_b,
            Pubkey::default(),
            VaultError::WrongPool
        );
        require_keys_eq!(
            ctx.accounts.vault_state.position_mint,
            Pubkey::default(),
            VaultError::PositionOpen
        );
        require_keys_eq!(
            ctx.accounts.vault_token_account_b.key(),
            ctx.accounts.vault_state.vault_token_account_b,
            VaultError::WrongPool
        );

        let effective_amount_in = if amount_in == u64::MAX {
            if a_to_b {
                ctx.accounts.vault_token_account.amount
            } else {
                ctx.accounts.vault_token_account_b.amount
            }
        } else {
            amount_in
        };

        require!(effective_amount_in > 0, VaultError::ZeroAmount);

        let vault = &mut ctx.accounts.vault_state;
        vault.in_market = true;

        let token_mint_key = vault.token_mint;
        let bump = vault.bump;
        let signer_seeds: &[&[&[u8]]] = &[&[b"vault", token_mint_key.as_ref(), &[bump]]];

        let _ = (
            min_amount_out,
            a_to_b,
            effective_amount_in,
            signer_seeds,
            &ctx.accounts.pool_state,
            &ctx.accounts.clmm_program,
            &ctx.remaining_accounts,
        );

        Ok(())
    }

    pub fn open_liquidity(
        ctx: Context<LiquidityOp>,
        tick_lower_index: i32,
        tick_upper_index: i32,
        liquidity_delta: u128,
    ) -> Result<()> {
        require_keys_eq!(
            ctx.accounts.admin.key(),
            ctx.accounts.vault_state.admin,
            VaultError::Unauthorized
        );
        require!(liquidity_delta > 0, VaultError::ZeroAmount);
        require!(tick_lower_index < tick_upper_index, VaultError::WrongPool);
        require_keys_eq!(
            ctx.accounts.vault_state.position_mint,
            Pubkey::default(),
            VaultError::PositionAlreadyOpen
        );

        let vault = &mut ctx.accounts.vault_state;
        vault.position_mint = ctx.accounts.position_mint.key();
        vault.in_market = true;

        let token_mint_key = vault.token_mint;
        let bump = vault.bump;
        let signer_seeds: &[&[&[u8]]] = &[&[b"vault", token_mint_key.as_ref(), &[bump]]];

        let _ = (
            signer_seeds,
            &ctx.accounts.pool_state,
            &ctx.accounts.clmm_program,
            &ctx.remaining_accounts,
        );

        Ok(())
    }

    pub fn close_liquidity(ctx: Context<LiquidityOp>) -> Result<()> {
        require_keys_eq!(
            ctx.accounts.admin.key(),
            ctx.accounts.vault_state.admin,
            VaultError::Unauthorized
        );
        require_keys_neq!(
            ctx.accounts.vault_state.position_mint,
            Pubkey::default(),
            VaultError::WrongPool
        );
        require_keys_eq!(
            ctx.accounts.position_mint.key(),
            ctx.accounts.vault_state.position_mint,
            VaultError::WrongPool
        );

        let token_mint_key = ctx.accounts.vault_state.token_mint;
        let bump = ctx.accounts.vault_state.bump;
        let signer_seeds: &[&[&[u8]]] = &[&[b"vault", token_mint_key.as_ref(), &[bump]]];

        let _ = (
            signer_seeds,
            &ctx.accounts.pool_state,
            &ctx.accounts.clmm_program,
            &ctx.remaining_accounts,
        );

        let vault = &mut ctx.accounts.vault_state;
        vault.position_mint = Pubkey::default();
        vault.in_market = ctx.accounts.vault_token_account_b.amount > 0;

        Ok(())
    }

    pub fn sync_vault(ctx: Context<SyncVault>) -> Result<()> {
        require_keys_eq!(
            ctx.accounts.vault_state.position_mint,
            Pubkey::default(),
            VaultError::PositionOpen
        );
        require!(
            ctx.accounts.vault_token_account_b.amount == 0,
            VaultError::TokenBNotZero
        );

        let vault = &mut ctx.accounts.vault_state;
        vault.total_tokens = ctx.accounts.vault_token_account.amount;
        vault.in_market = false;
        Ok(())
    }
}

#[derive(Accounts)]
pub struct InitializeVault<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    pub token_mint: Account<'info, Mint>,

    #[account(
        init,
        payer = admin,
        space = 8 + 32 * 7 + 8 * 2 + 1 * 5,
        seeds = [b"vault", token_mint.key().as_ref()],
        bump
    )]
    pub vault_state: Account<'info, VaultState>,

    #[account(
        init,
        payer = admin,
        token::mint = token_mint,
        token::authority = vault_state,
        seeds = [b"vault_tokens", token_mint.key().as_ref()],
        bump
    )]
    pub vault_token_account: Account<'info, TokenAccount>,

    #[account(
        init,
        payer = admin,
        mint::decimals = 6,
        mint::authority = vault_state,
        seeds = [b"share_mint", token_mint.key().as_ref()],
        bump
    )]
    pub share_mint: Account<'info, Mint>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
pub struct AddPairToken<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        mut,
        has_one = admin,
        seeds = [b"vault", vault_state.token_mint.as_ref()],
        bump = vault_state.bump
    )]
    pub vault_state: Account<'info, VaultState>,

    pub token_mint_b: Account<'info, Mint>,

    #[account(
        init,
        payer = admin,
        token::mint = token_mint_b,
        token::authority = vault_state,
        seeds = [b"vault_tokens_b", token_mint_b.key().as_ref()],
        bump
    )]
    pub vault_token_account_b: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
    pub rent: Sysvar<'info, Rent>,
}

#[derive(Accounts)]
pub struct CreateUserCard<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    pub vault_state: Account<'info, VaultState>,

    #[account(
        init,
        payer = user,
        space = 8 + 32 + 32 + 8 + 8 + 1,
        seeds = [b"user_card", vault_state.key().as_ref(), user.key().as_ref()],
        bump
    )]
    pub user_card: Account<'info, UserCard>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(
        mut,
        has_one = token_mint,
        has_one = vault_token_account,
        has_one = share_mint,
        seeds = [b"vault", token_mint.key().as_ref()],
        bump = vault_state.bump
    )]
    pub vault_state: Account<'info, VaultState>,

    #[account(
        mut,
        has_one = owner,
        constraint = user_card.vault == vault_state.key(),
        seeds = [b"user_card", vault_state.key().as_ref(), user.key().as_ref()],
        bump = user_card.bump
    )]
    pub user_card: Account<'info, UserCard>,

    pub token_mint: Account<'info, Mint>,

    #[account(mut)]
    pub user_token_account: Account<'info, TokenAccount>,

    #[account(mut)]
    pub vault_token_account: Account<'info, TokenAccount>,

    #[account(mut)]
    pub share_mint: Account<'info, Mint>,

    #[account(mut)]
    pub user_share_account: Account<'info, TokenAccount>,

    pub owner: SystemAccount<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    #[account(mut)]
    pub user: Signer<'info>,

    #[account(
        mut,
        has_one = token_mint,
        has_one = vault_token_account,
        has_one = share_mint,
        seeds = [b"vault", token_mint.key().as_ref()],
        bump = vault_state.bump
    )]
    pub vault_state: Account<'info, VaultState>,

    #[account(
        mut,
        has_one = owner,
        constraint = user_card.vault == vault_state.key(),
        seeds = [b"user_card", vault_state.key().as_ref(), user.key().as_ref()],
        bump = user_card.bump
    )]
    pub user_card: Account<'info, UserCard>,

    pub token_mint: Account<'info, Mint>,

    #[account(mut)]
    pub user_token_account: Account<'info, TokenAccount>,

    #[account(mut)]
    pub vault_token_account: Account<'info, TokenAccount>,

    #[account(mut)]
    pub share_mint: Account<'info, Mint>,

    #[account(mut)]
    pub user_share_account: Account<'info, TokenAccount>,

    pub owner: SystemAccount<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Swap<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        mut,
        has_one = admin,
        has_one = token_mint,
        has_one = vault_token_account,
        seeds = [b"vault", vault_state.token_mint.as_ref()],
        bump = vault_state.bump
    )]
    pub vault_state: Account<'info, VaultState>,

    pub token_mint: Account<'info, Mint>,

    #[account(mut)]
    pub vault_token_account: Account<'info, TokenAccount>,

    #[account(mut)]
    pub vault_token_account_b: Account<'info, TokenAccount>,

    /// CHECK: Состояние пула Raydium CLMM
    #[account(mut)]
    pub pool_state: UncheckedAccount<'info>,

    /// CHECK: Программа Raydium CLMM
    pub clmm_program: UncheckedAccount<'info>,

    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct LiquidityOp<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        mut,
        has_one = admin,
        has_one = vault_token_account,
        seeds = [b"vault", vault_state.token_mint.as_ref()],
        bump = vault_state.bump
    )]
    pub vault_state: Account<'info, VaultState>,

    #[account(mut)]
    pub vault_token_account: Account<'info, TokenAccount>,

    #[account(mut)]
    pub vault_token_account_b: Account<'info, TokenAccount>,

    /// CHECK: NFT Mint позиции ликвидности Raydium CLMM
    #[account(mut)]
    pub position_mint: UncheckedAccount<'info>,

    /// CHECK: Состояние пула Raydium CLMM
    #[account(mut)]
    pub pool_state: UncheckedAccount<'info>,

    /// CHECK: Программа Raydium CLMM
    pub clmm_program: UncheckedAccount<'info>,

    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct SyncVault<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        mut,
        has_one = admin,
        has_one = vault_token_account,
        has_one = vault_token_account_b,
        seeds = [b"vault", vault_state.token_mint.as_ref()],
        bump = vault_state.bump
    )]
    pub vault_state: Account<'info, VaultState>,

    pub vault_token_account: Account<'info, TokenAccount>,
    pub vault_token_account_b: Account<'info, TokenAccount>,
}

#[account]
pub struct VaultState {
    pub admin: Pubkey,
    pub token_mint: Pubkey,
    pub vault_token_account: Pubkey,
    pub share_mint: Pubkey,
    pub token_mint_b: Pubkey,
    pub vault_token_account_b: Pubkey,
    pub position_mint: Pubkey,
    pub total_tokens: u64,
    pub total_shares: u64,
    pub in_market: bool,
    pub bump: u8,
    pub vault_tokens_bump: u8,
    pub share_mint_bump: u8,
    pub vault_tokens_b_bump: u8,
}

#[account]
pub struct UserCard {
    pub vault: Pubkey,
    pub owner: Pubkey,
    pub deposited: u64,
    pub shares: u64,
    pub bump: u8,
}

#[error_code]
pub enum VaultError {
    #[msg("Сумма должна быть больше нуля")]
    ZeroAmount,
    #[msg("Депозит слишком мал: количество share-токенов равно нулю")]
    SharesTooSmall,
    #[msg("Вывод слишком мал: количество токенов равно нулю")]
    WithdrawTooSmall,
    #[msg("В vault нет выпущенных share-токенов")]
    VaultEmpty,
    #[msg("Недостаточно share-токенов на карточке")]
    InsufficientShares,
    #[msg("Средства vault сейчас в рынке (in_market), операции временно недоступны")]
    InMarket,
    #[msg("На балансе TOKEN_B ещё остались токены")]
    TokenBNotZero,
    #[msg("Доступ разрешён только администратору vault")]
    Unauthorized,
    #[msg("Второй токен пары уже задан для этого vault")]
    PairTokenAlreadySet,
    #[msg("Передан некорректный пул или токен пары")]
    WrongPool,
    #[msg("Позиция ликвидности уже открыта")]
    PositionAlreadyOpen,
    #[msg("Сначала необходимо закрыть открытую позицию ликвидности")]
    PositionOpen,
    #[msg("Переполнение при вычислениях")]
    MathOverflow,
}