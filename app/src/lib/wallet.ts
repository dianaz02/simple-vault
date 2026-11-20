import { Keypair, PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";

const DEV_KEY_STORAGE = "simple_vault_dev_keypair_v1";

export interface ConnectedWallet {
  publicKey: PublicKey;
  kind: "phantom" | "dev";
  signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T>;
}

interface PhantomProvider {
  isPhantom?: boolean;
  publicKey?: PublicKey;
  connect(): Promise<{ publicKey: PublicKey }>;
  signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T>;
}

function getPhantom(): PhantomProvider | null {
  const w = window as unknown as { phantom?: { solana?: PhantomProvider } };
  const provider = w.phantom?.solana;
  return provider?.isPhantom ? provider : null;
}

export function hasPhantom(): boolean {
  return getPhantom() !== null;
}

export async function connectPhantom(): Promise<ConnectedWallet> {
  const provider = getPhantom();
  if (!provider) throw new Error("Кошелёк Phantom не найден в браузере.");
  const res = await provider.connect();
  const pk = res.publicKey ?? provider.publicKey;
  if (!pk) throw new Error("Не удалось получить адрес Phantom.");
  return {
    publicKey: new PublicKey(pk.toBase58()),
    kind: "phantom",
    signTransaction: (tx) => provider.signTransaction(tx),
  };
}

export function connectDevWallet(): ConnectedWallet {
  if (!import.meta.env.DEV) {
    throw new Error("Тестовый кошелёк доступен только в режиме yarn dev.");
  }
  let keypair: Keypair;
  const saved = localStorage.getItem(DEV_KEY_STORAGE);
  if (saved) {
    keypair = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(saved) as number[]));
  } else {
    keypair = Keypair.generate();
    localStorage.setItem(DEV_KEY_STORAGE, JSON.stringify(Array.from(keypair.secretKey)));
  }
  return {
    publicKey: keypair.publicKey,
    kind: "dev",
    async signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T> {
      if (tx instanceof Transaction) {
        tx.partialSign(keypair);
      }
      return tx;
    },
  };
}