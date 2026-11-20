import { useCallback, useEffect, useMemo, useState } from "react";
import { Connection, PublicKey } from "@solana/web3.js";
import config from "./vault-config.json";
import { formatBaseUnits, parseAmountToBaseUnits } from "./lib/amount";
import {
  previewDepositShares,
  previewWithdrawTokens,
  sharePriceScaled,
} from "./lib/math";
import { humanizeError } from "./lib/errors";
import {
  connectDevWallet,
  ConnectedWallet,
  connectPhantom,
  hasPhantom,
} from "./lib/wallet";
import {
  createUserCardTx,
  depositTx,
  fetchUserSnapshot,
  fetchVaultSnapshot,
  getRpcUrl,
  UserSnapshot,
  VaultSnapshot,
  withdrawTx,
} from "./lib/vault";

export default function App() {
  const connection = useMemo(() => new Connection(getRpcUrl(), "confirmed"), []);
  const [wallet, setWallet] = useState<ConnectedWallet | null>(null);
  const [vault, setVault] = useState<VaultSnapshot | null>(null);
  const [user, setUser] = useState<UserSnapshot | null>(null);

  const [depositInput, setDepositInput] = useState("");
  const [withdrawInput, setWithdrawInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [txSig, setTxSig] = useState("");

  const refreshAll = useCallback(async () => {
    try {
      const v = await fetchVaultSnapshot(connection);
      setVault(v);
      if (wallet) {
        const u = await fetchUserSnapshot(
          connection,
          wallet.publicKey,
          new PublicKey(v.shareMint)
        );
        setUser(u);
      } else {
        setUser(null);
      }
    } catch (e) {
      setErrorMsg(humanizeError(e));
    }
  }, [connection, wallet]);

  useEffect(() => {
    refreshAll();
    const id = window.setInterval(refreshAll, 20_000);
    return () => window.clearInterval(id);
  }, [refreshAll]);

  const handleConnectPhantom = async () => {
    setErrorMsg("");
    setStatusMsg("");
    try {
      const w = await connectPhantom();
      setWallet(w);
    } catch (e) {
      setErrorMsg(humanizeError(e));
    }
  };

  const handleConnectDev = () => {
    setErrorMsg("");
    setStatusMsg("");
    try {
      const w = connectDevWallet();
      setWallet(w);
    } catch (e) {
      setErrorMsg(humanizeError(e));
    }
  };

  const handleCreateCard = async () => {
    if (!wallet) return;
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    setTxSig("");
    try {
      const sig = await createUserCardTx(connection, wallet);
      setTxSig(sig);
      setStatusMsg("Карточка создана.");
      await refreshAll();
    } catch (e) {
      setErrorMsg(humanizeError(e));
    } finally {
      setBusy(false);
    }
  };

  const depositBase = parseAmountToBaseUnits(depositInput, config.tokenADecimals);
  const previewShares =
    depositBase && depositBase > 0n && vault
      ? previewDepositShares(depositBase, vault.totalTokens, vault.totalShares)
      : 0n;

  const exceedsDepositBalance =
    depositBase !== null && user !== null && depositBase > user.tokenABalance;
  const depositTooSmall =
    depositBase !== null &&
    depositBase > 0n &&
    vault !== null &&
    vault.totalShares > 0n &&
    vault.totalTokens > 0n &&
    previewShares === 0n;

  const canDeposit =
    Boolean(wallet) &&
    Boolean(vault?.initialized) &&
    !vault?.inMarket &&
    Boolean(user?.hasCard) &&
    !busy &&
    depositBase !== null &&
    depositBase > 0n &&
    !exceedsDepositBalance &&
    !depositTooSmall;

  const handleDeposit = async () => {
    if (!wallet || !canDeposit || !depositBase) return;
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    setTxSig("");
    try {
      const sig = await depositTx(connection, wallet, depositBase);
      setTxSig(sig);
      setDepositInput("");
      setStatusMsg("Депозит выполнен.");
      await refreshAll();
    } catch (e) {
      setErrorMsg(humanizeError(e));
    } finally {
      setBusy(false);
    }
  };

  const withdrawBase = parseAmountToBaseUnits(withdrawInput, config.shareDecimals);
  const previewTokens =
    withdrawBase && withdrawBase > 0n && vault
      ? previewWithdrawTokens(withdrawBase, vault.totalTokens, vault.totalShares)
      : 0n;

  const exceedsWithdrawBalance =
    withdrawBase !== null && user !== null && withdrawBase > user.shareBalance;
  const withdrawTooSmall =
    withdrawBase !== null &&
    withdrawBase > 0n &&
    vault !== null &&
    vault.totalShares > 0n &&
    vault.totalTokens > 0n &&
    previewTokens === 0n;

  const canWithdraw =
    Boolean(wallet) &&
    Boolean(vault?.initialized) &&
    !vault?.inMarket &&
    Boolean(user?.hasCard) &&
    !busy &&
    withdrawBase !== null &&
    withdrawBase > 0n &&
    !exceedsWithdrawBalance &&
    !withdrawTooSmall;

  const handleWithdraw = async () => {
    if (!wallet || !canWithdraw || !withdrawBase) return;
    setBusy(true);
    setErrorMsg("");
    setStatusMsg("");
    setTxSig("");
    try {
      const sig = await withdrawTx(connection, wallet, withdrawBase);
      setTxSig(sig);
      setWithdrawInput("");
      setStatusMsg("Вывод выполнен.");
      await refreshAll();
    } catch (e) {
      setErrorMsg(humanizeError(e));
    } finally {
      setBusy(false);
    }
  };

  const pricePerShare = vault
    ? sharePriceScaled(vault.totalTokens, vault.totalShares, 1_000_000n)
    : 1_000_000n;

  const userSharesValueInA =
    user && vault
      ? previewWithdrawTokens(user.shareBalance, vault.totalTokens, vault.totalShares)
      : 0n;

  return (
    <main style={{ maxWidth: 680, margin: "32px auto", fontFamily: "sans-serif", padding: "0 16px" }}>
      <h1>Simple Vault ({config.cluster})</h1>

      <section style={{ border: "1px solid #ccc", padding: 16, borderRadius: 8, marginBottom: 16 }}>
        <h2>Кошелёк</h2>
        {!wallet ? (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button onClick={handleConnectPhantom}>Подключить Phantom</button>
            {import.meta.env.DEV && (
              <button onClick={handleConnectDev}>Тестовый кошелёк</button>
            )}
            {!hasPhantom() && !import.meta.env.DEV && (
              <span style={{ color: "#b00" }}>Кошелёк не найден</span>
            )}
          </div>
        ) : (
          <div>
            <div>Адрес: <code>{wallet.publicKey.toBase58()}</code> ({wallet.kind})</div>
            <div style={{ fontSize: 13, color: "#555", marginTop: 4 }}>
              Пополнение devnet: <code>yarn faucet {wallet.publicKey.toBase58()}</code>
            </div>
          </div>
        )}
      </section>

      <section style={{ border: "1px solid #ccc", padding: 16, borderRadius: 8, marginBottom: 16 }}>
        <h2>Vault</h2>
        {!vault ? (
          <div>Загрузка...</div>
        ) : !vault.initialized ? (
          <div>Vault ещё не создан (проверьте <code>app/src/vault-config.json</code>).</div>
        ) : (
          <div>
            <div>Токенов в vault: <strong>{formatBaseUnits(vault.totalTokens, config.tokenADecimals)} {config.tokenASymbol}</strong></div>
            <div>Выпущено shares: <strong>{formatBaseUnits(vault.totalShares, config.shareDecimals)}</strong></div>
            <div>Цена 1 share: <strong>≈ {formatBaseUnits(pricePerShare, 6)} {config.tokenASymbol}</strong></div>
            <div>
              Режим:{" "}
              <strong>{vault.inMarket ? "Деньги в рынке" : "Обычный"}</strong>
            </div>
            {vault.inMarket && (
              <p style={{ color: "#b45309", marginTop: 8 }}>
                Внесение и вывод выключены: средства vault сейчас в рынке (in_market). Ожидается завершение операций и sync_vault.
              </p>
            )}
          </div>
        )}
      </section>

      {wallet && user && (
        <section style={{ border: "1px solid #ccc", padding: 16, borderRadius: 8, marginBottom: 16 }}>
          <h2>Мой счёт</h2>
          <div>SOL: <strong>{formatBaseUnits(user.solLamports, 9)}</strong></div>
          <div>
            {config.tokenASymbol}: <strong>{formatBaseUnits(user.tokenABalance, config.tokenADecimals)}</strong>
          </div>
          <div>
            Shares: <strong>{formatBaseUnits(user.shareBalance, config.shareDecimals)}</strong>{" "}
            (≈ {formatBaseUnits(userSharesValueInA, config.tokenADecimals)} {config.tokenASymbol})
          </div>

          <div style={{ marginTop: 12 }}>
            {!user.hasCard ? (
              <button disabled={busy || !vault?.initialized} onClick={handleCreateCard}>
                Создать карточку
              </button>
            ) : (
              <span>Карточка активна</span>
            )}
          </div>
        </section>
      )}

      {wallet && user?.hasCard && vault?.initialized && (
        <section style={{ border: "1px solid #ccc", padding: 16, borderRadius: 8, marginBottom: 16 }}>
          <h2>Внести и вывести</h2>

          <div style={{ marginBottom: 16 }}>
            <label>
              Внести ({config.tokenASymbol}):{" "}
              <input
                value={depositInput}
                onChange={(e) => setDepositInput(e.target.value)}
                placeholder="100.5"
                disabled={vault.inMarket || busy}
              />
            </label>
            <button
              style={{ marginLeft: 8 }}
              disabled={!canDeposit}
              onClick={handleDeposit}
            >
              Внести
            </button>
            {depositBase && depositBase > 0n && (
              <div style={{ fontSize: 13, marginTop: 4 }}>
                Получите ≈ {formatBaseUnits(previewShares, config.shareDecimals)} shares
              </div>
            )}
            {exceedsDepositBalance && (
              <div style={{ color: "#b00", fontSize: 13 }}>
                У вас только {formatBaseUnits(user.tokenABalance, config.tokenADecimals)} {config.tokenASymbol}
              </div>
            )}
            {depositTooSmall && (
              <div style={{ color: "#b00", fontSize: 13 }}>
                Слишком мало: за эту сумму вы получите 0
              </div>
            )}
          </div>

          <div>
            <label>
              Вывести (shares):{" "}
              <input
                value={withdrawInput}
                onChange={(e) => setWithdrawInput(e.target.value)}
                placeholder="40.25"
                disabled={vault.inMarket || busy}
              />
            </label>
            <button
              style={{ marginLeft: 8 }}
              disabled={!canWithdraw}
              onClick={handleWithdraw}
            >
              Вывести
            </button>
            {withdrawBase && withdrawBase > 0n && (
              <div style={{ fontSize: 13, marginTop: 4 }}>
                Получите ≈ {formatBaseUnits(previewTokens, config.tokenADecimals)} {config.tokenASymbol}
              </div>
            )}
            {exceedsWithdrawBalance && (
              <div style={{ color: "#b00", fontSize: 13 }}>
                У вас только {formatBaseUnits(user.shareBalance, config.shareDecimals)} shares
              </div>
            )}
            {withdrawTooSmall && (
              <div style={{ color: "#b00", fontSize: 13 }}>
                Слишком мало: за эту сумму вы получите 0
              </div>
            )}
          </div>
        </section>
      )}

      {statusMsg && <div style={{ color: "green", marginBottom: 8 }}>{statusMsg}</div>}
      {errorMsg && <div style={{ color: "#b00", marginBottom: 8 }}>{errorMsg}</div>}
      {txSig && (
        <div style={{ fontSize: 13 }}>
          Транзакция:{" "}
          <a
            href={`https://explorer.solana.com/tx/${txSig}?cluster=devnet`}
            target="_blank"
            rel="noreferrer"
          >
            {txSig}
          </a>
        </div>
      )}
    </main>
  );
}