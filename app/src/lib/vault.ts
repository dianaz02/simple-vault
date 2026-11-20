import { Connection, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import config from "../vault-config.json";
import { ConnectedWallet } from "./wallet";

export interface VaultSnapshot {
  initialized: boolean;
  admin: string;
  tokenMint: string;
  shareMint: string;
  totalTokens: bigint;
  totalShares: bigint;
  inMarket: boolean;
}

export interface UserSnapshot {
  hasCard: boolean;
  cardDeposited: bigint;
  cardShares: bigint;
  solLamports: bigint;
  tokenABalance: bigint;
  shareBalance: bigint;
}

export function getRpcUrl(): string {
  const envUrl = import.meta.env.VITE_RPC_URL as string | undefined;
  return envUrl && envUrl.trim().length > 0 ? envUrl.trim() : config.rpcUrl;
}

export function getVaultPdas(tokenMint: PublicKey = new PublicKey(config.tokenAMint)) {
  const programId = new PublicKey(config.programId);
  const [vaultState] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault"), tokenMint.toBuffer()],
    programId
  );
  const [vaultTokenAccount] = PublicKey.findProgramAddressSync(
    [Buffer.from("vault_tokens"), tokenMint.toBuffer()],
    programId
  );
  const [shareMint] = PublicKey.findProgramAddressSync(
    [Buffer.from("share_mint"), tokenMint.toBuffer()],
    programId
  );
  return { programId, vaultState, vaultTokenAccount, shareMint };
}

export function getUserCardPda(vaultState: PublicKey, user: PublicKey): PublicKey {
  const programId = new PublicKey(config.programId);
  const [card] = PublicKey.findProgramAddressSync(
    [Buffer.from("user_card"), vaultState.toBuffer(), user.toBuffer()],
    programId
  );
  return card;
}

export async function fetchVaultSnapshot(connection: Connection): Promise<VaultSnapshot> {
  const { vaultState, vaultTokenAccount, shareMint } = getVaultPdas();
  const info = await connection.getAccountInfo(vaultState);
  if (!info || info.data.length < 180) {
    return {
      initialized: false,
      admin: "",
      tokenMint: config.tokenAMint,
      shareMint: shareMint.toBase58(),
      totalTokens: 0n,
      totalShares: 0n,
      inMarket: false,
    };
  }

  // Layout VaultState: 8 (disc) + 32*7 (pubkeys) = 232 -> total_tokens (u64), total_shares (u64), in_market (bool)
  const data = info.data;
  const admin = new PublicKey(data.subarray(8, 40)).toBase58();
  const totalTokens = data.readBigUInt64LE(232);
  const totalShares = data.readBigUInt64LE(240);
  const inMarket = data[248] === 1;

  let liveTokens = totalTokens;
  try {
    const vaultAcc = await getAccount(connection, vaultTokenAccount);
    liveTokens = vaultAcc.amount;
  } catch {
    // используем значение из состояния vault
  }

  return {
    initialized: true,
    admin,
    tokenMint: config.tokenAMint,
    shareMint: shareMint.toBase58(),
    totalTokens: liveTokens,
    totalShares,
    inMarket,
  };
}

export async function fetchUserSnapshot(
  connection: Connection,
  user: PublicKey,
  shareMint: PublicKey
): Promise<UserSnapshot> {
  const { vaultState } = getVaultPdas();
  const cardPda = getUserCardPda(vaultState, user);
  const tokenAMint = new PublicKey(config.tokenAMint);

  const [solLamports, cardInfo] = await Promise.all([
    connection.getBalance(user).then((n) => BigInt(n)),
    connection.getAccountInfo(cardPda),
  ]);

  let hasCard = false;
  let cardDeposited = 0n;
  let cardShares = 0n;
  if (cardInfo && cardInfo.data.length >= 96) {
    hasCard = true;
    cardDeposited = cardInfo.data.readBigUInt64LE(72);
    cardShares = cardInfo.data.readBigUInt64LE(80);
  }

  const userTokenAta = getAssociatedTokenAddressSync(tokenAMint, user);
  const userShareAta = getAssociatedTokenAddressSync(shareMint, user);

  let tokenABalance = 0n;
  let shareBalance = 0n;
  try {
    tokenABalance = (await getAccount(connection, userTokenAta)).amount;
  } catch {}
  try {
    shareBalance = (await getAccount(connection, userShareAta)).amount;
  } catch {}

  return { hasCard, cardDeposited, cardShares, solLamports, tokenABalance, shareBalance };
}

async function anchorDiscriminator(name: string): Promise<Buffer> {
  const enc = new TextEncoder().encode(`global:${name}`);
  const hash = await crypto.subtle.digest("SHA-256", enc);
  return Buffer.from(hash).subarray(0, 8);
}

async function sendSigned(
  connection: Connection,
  wallet: ConnectedWallet,
  tx: Transaction
): Promise<string> {
  tx.feePayer = wallet.publicKey;
  const latest = await connection.getLatestBlockhash();
  tx.recentBlockhash = latest.blockhash;
  const signed = await wallet.signTransaction(tx);
  const sig = await connection.sendRawTransaction(signed.serialize());
  await connection.confirmTransaction({ signature: sig, ...latest }, "confirmed");
  return sig;
}

export async function createUserCardTx(
  connection: Connection,
  wallet: ConnectedWallet
): Promise<string> {
  const { vaultState } = getVaultPdas();
  const cardPda = getUserCardPda(vaultState, wallet.publicKey);
  const disc = await anchorDiscriminator("create_user_card");

  const tx = new Transaction().add({
    programId: new PublicKey(config.programId),
    keys: [
      { pubkey: wallet.publicKey, isSigner: true, isWritable: true },
      { pubkey: vaultState, isSigner: false, isWritable: false },
      { pubkey: cardPda, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: disc,
  });
  return sendSigned(connection, wallet, tx);
}

export async function depositTx(
  connection: Connection,
  wallet: ConnectedWallet,
  amountBase: bigint
): Promise<string> {
  const tokenAMint = new PublicKey(config.tokenAMint);
  const { programId, vaultState, vaultTokenAccount, shareMint } = getVaultPdas(tokenAMint);
  const cardPda = getUserCardPda(vaultState, wallet.publicKey);
  const userTokenAta = getAssociatedTokenAddressSync(tokenAMint, wallet.publicKey);
  const userShareAta = getAssociatedTokenAddressSync(shareMint, wallet.publicKey);

  const tx = new Transaction();
  try {
    await getAccount(connection, userShareAta);
  } catch {
    tx.add(
      createAssociatedTokenAccountInstruction(
        wallet.publicKey,
        userShareAta,
        wallet.publicKey,
        shareMint
      )
    );
  }

  const disc = await anchorDiscriminator("deposit");
  const amtBuf = Buffer.alloc(8);
  amtBuf.writeBigUInt64LE(amountBase);

  tx.add({
    programId,
    keys: [
      { pubkey: wallet.publicKey, isSigner: true, isWritable: true },
      { pubkey: vaultState, isSigner: false, isWritable: true },
      { pubkey: cardPda, isSigner: false, isWritable: true },
      { pubkey: tokenAMint, isSigner: false, isWritable: false },
      { pubkey: userTokenAta, isSigner: false, isWritable: true },
      { pubkey: vaultTokenAccount, isSigner: false, isWritable: true },
      { pubkey: shareMint, isSigner: false, isWritable: true },
      { pubkey: userShareAta, isSigner: false, isWritable: true },
      { pubkey: wallet.publicKey, isSigner: false, isWritable: false },
      { pubkey: new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"), isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([disc, amtBuf]),
  });

  return sendSigned(connection, wallet, tx);
}

export async function withdrawTx(
  connection: Connection,
  wallet: ConnectedWallet,
  sharesBase: bigint
): Promise<string> {
  const tokenAMint = new PublicKey(config.tokenAMint);
  const { programId, vaultState, vaultTokenAccount, shareMint } = getVaultPdas(tokenAMint);
  const cardPda = getUserCardPda(vaultState, wallet.publicKey);
  const userTokenAta = getAssociatedTokenAddressSync(tokenAMint, wallet.publicKey);
  const userShareAta = getAssociatedTokenAddressSync(shareMint, wallet.publicKey);

  const tx = new Transaction();
  try {
    await getAccount(connection, userTokenAta);
  } catch {
    tx.add(
      createAssociatedTokenAccountInstruction(
        wallet.publicKey,
        userTokenAta,
        wallet.publicKey,
        tokenAMint
      )
    );
  }

  const disc = await anchorDiscriminator("withdraw");
  const amtBuf = Buffer.alloc(8);
  amtBuf.writeBigUInt64LE(sharesBase);

  tx.add({
    programId,
    keys: [
      { pubkey: wallet.publicKey, isSigner: true, isWritable: true },
      { pubkey: vaultState, isSigner: false, isWritable: true },
      { pubkey: cardPda, isSigner: false, isWritable: true },
      { pubkey: tokenAMint, isSigner: false, isWritable: false },
      { pubkey: userTokenAta, isSigner: false, isWritable: true },
      { pubkey: vaultTokenAccount, isSigner: false, isWritable: true },
      { pubkey: shareMint, isSigner: false, isWritable: true },
      { pubkey: userShareAta, isSigner: false, isWritable: true },
      { pubkey: wallet.publicKey, isSigner: false, isWritable: false },
      { pubkey: new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"), isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([disc, amtBuf]),
  });

  return sendSigned(connection, wallet, tx);
}