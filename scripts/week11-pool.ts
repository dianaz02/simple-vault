import { readFileSync, writeFileSync } from "fs";
import { resolve } from "path";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { Raydium, TxVersion } from "@raydium-io/raydium-sdk-v2";
import Decimal from "decimal.js";

const RPC_URL =
  process.env.DEVNET_RPC ||
  process.env.DEVNET_RPC_URL ||
  "https://api.devnet.solana.com";
const KEYPAIR_PATH = resolve("payer-keypair.json");
const TUSDC_MINT = "5ZFd1Vovc58nXLkRPLeNhoMK6rjt97TR8TVHNb6yZxPM";
const TSOL_MINT = "4LDp9VmxQ8yTVBLyKYHyQjoQ6Cfdfs59vpXz3hLT7TYk";
const DEVNET_CLMM_PROGRAM_ID = "DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH";

async function main() {
  const secretKey = Uint8Array.from(JSON.parse(readFileSync(KEYPAIR_PATH, "utf8")));
  const owner = Keypair.fromSecretKey(secretKey);
  const connection = new Connection(RPC_URL, {
    commitment: "confirmed",
    confirmTransactionInitialTimeout: 60000,
  });

  const tusdcMint = new PublicKey(TUSDC_MINT);
  const tsolMint = new PublicKey(TSOL_MINT);

  const tusdcInfo = await connection.getAccountInfo(tusdcMint);
  const tsolInfo = await connection.getAccountInfo(tsolMint);
  console.log("tusdcMint:", tusdcMint.toBase58(), "exists:", !!tusdcInfo, "owner:", tusdcInfo?.owner?.toBase58(), "len:", tusdcInfo?.data?.length);
  console.log("tsolMint:", tsolMint.toBase58(), "exists:", !!tsolInfo, "owner:", tsolInfo?.owner?.toBase58(), "len:", tsolInfo?.data?.length);
  const programId = new PublicKey(DEVNET_CLMM_PROGRAM_ID);

  const programInfo = await connection.getAccountInfo(programId);
  console.log(
    "Program exists:",
    !!programInfo,
    "executable:",
    programInfo?.executable,
    "owner:",
    programInfo?.owner?.toBase58()
  );
  if (!programInfo?.executable) {
    throw new Error(`Program ${DEVNET_CLMM_PROGRAM_ID} is not executable on Devnet`);
  }

  const raydium = await Raydium.load({
    owner,
    connection,
    cluster: "devnet",
    disableFeatureCheck: true,
    disableLoadToken: true,
    blockhashCommitment: "confirmed",
  });

  const clmmConfigs = await raydium.api.getClmmConfigs();
  const config = clmmConfigs[0];
  console.log("Config:", config);

  const [mintA, mintB] =
    tsolMint.toBase58() < tusdcMint.toBase58()
      ? [
          { address: tsolMint.toBase58(), decimals: 6, programId: TOKEN_PROGRAM_ID.toBase58() },
          { address: tusdcMint.toBase58(), decimals: 6, programId: TOKEN_PROGRAM_ID.toBase58() },
        ]
      : [
          { address: tusdcMint.toBase58(), decimals: 6, programId: TOKEN_PROGRAM_ID.toBase58() },
          { address: tsolMint.toBase58(), decimals: 6, programId: TOKEN_PROGRAM_ID.toBase58() },
        ];

  const initialPrice = new Decimal(1);

  const initPoolRes: any = await raydium.clmm.createPool({
    programId,
    mint1: mintA as any,
    mint2: mintB as any,
    ammConfig: { ...config, id: new PublicKey(config.id) } as any,
    initialPrice,
    txVersion: TxVersion.V0,
  });

  console.log("Pool ID:", initPoolRes.extInfo?.address?.id ?? initPoolRes.extInfo?.address?.poolId?.toBase58());

  let execRes: any;
try {
  execRes = await initPoolRes.execute({ sendAndConfirm: true });
  console.log("execRes:", execRes);
} catch (err: any) {
  console.error("Execute error:", err);
  if (err?.logs) console.error("Logs:", err.logs);
  const failedTxId =
    err?.txId ??
    "2mJB8rMuig3frNRvVwfDh9mVcamiSuvL9yoUnghFi6QjngD61DdnFGnh14adv7VtKtPy4bCCXaVBeyH8ZVpgGL1v";
  const txDetails = await connection.getTransaction(failedTxId, {
    commitment: "confirmed",
    maxSupportedTransactionVersion: 0,
  });
  console.error("Meta logs:", txDetails?.meta?.logMessages);
  throw err;
}

  const poolId =
    initPoolRes.extInfo?.address?.id ??
    initPoolRes.extInfo?.address?.poolId?.toBase58();

  writeFileSync(
    resolve("devnet-pool.json"),
    JSON.stringify(
      {
        cluster: "devnet",
        programId: DEVNET_CLMM_PROGRAM_ID,
        poolId,
        mintA,
        mintB,
        configId: config.id,
        txId: execRes?.txId ?? null,
      },
      null,
      2
    )
  );
  console.log("Saved devnet-pool.json");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});