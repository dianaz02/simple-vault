import { readFileSync } from "fs";
import { resolve } from "path";
import { Connection, Keypair } from "@solana/web3.js";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";

const RPC_URL = "https://api.devnet.solana.com";
const KEYPAIR_PATH = resolve("payer-keypair.json");
const DECIMALS = 6;
const AMOUNT_TO_MINT = 1_000_000n * 10n ** 6n; // 1,000,000 tUSDC (6 decimals)

async function main() {
  const secretKey = Uint8Array.from(JSON.parse(readFileSync(KEYPAIR_PATH, "utf8")));
  const payer = Keypair.fromSecretKey(secretKey);
  const connection = new Connection(RPC_URL, "confirmed");

  const mint = await createMint(
    connection,
    payer,
    payer.publicKey,
    null,
    DECIMALS
  );

  const ata = await getOrCreateAssociatedTokenAccount(
    connection,
    payer,
    mint,
    payer.publicKey
  );

  const sig = await mintTo(
    connection,
    payer,
    mint,
    ata.address,
    payer,
    AMOUNT_TO_MINT
  );

  console.log("NEW TUSDC MINT:", mint.toBase58());
  console.log("ATA:", ata.address.toBase58());
  console.log("MINT TX:", sig);
}

main().catch((err) => {
  console.error(err);
  throw err;
});
