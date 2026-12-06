import { useEffect, useState } from "react";
import { useAccount, useSwitchChain, useWalletClient } from "wagmi";
import { createQuote, dollarBalances, pay, PRACTICE_URL, SAMPLE_ORDER } from "../api";
import { go, receiptPath } from "../nav";
import { isMiniPay, projectId, useGoogleSignIn, useWalletModal } from "../wallet";
import { PracticeCheckout } from "./PracticeCheckout";

// The ten-cent trial: buy from Agent Vault's practice store. The payment is
// real (Celo mainnet); the store is a practice one and Agent Vault types a
// test card, so no card gets charged. One action at a time, never three.

const FAUCET = "https://app.faucetdrops.io";
const FAUCET_CODE = "QXO4ND";
const NEED = 0.1;
// MiniPay tops up from local cards, banks and mobile money.
const MINIPAY_ADD_CASH = "https://link.minipay.xyz/add_cash?tokens=USDT,USDC";
const openInMiniPay = () => `https://link.minipay.xyz/browse?url=${encodeURIComponent(`${location.origin}/#try`)}`;

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const STEPS = ["Wallet", "Ten cents", "Buy"];

export function TryIt() {
  const { open } = useWalletModal();
  const google = useGoogleSignIn();
  const { address, isConnected, chainId } = useAccount();
  const { data: wallet } = useWalletClient();
  const { switchChainAsync } = useSwitchChain();
  const [bal, setBal] = useState<{ USDT: number; USDC: number } | null>(null);
  const [busy, setBusy] = useState<"" | "pricing" | "signing">("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  // Keep the balance fresh while someone tops up in another app.
  useEffect(() => {
    if (!address) return setBal(null);
    let alive = true;
    const load = () => dollarBalances(address).then((b) => alive && setBal(b));
    load();
    const id = setInterval(load, 6000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [address]);

  const coin = bal ? (bal.USDT >= NEED ? "USDT" : bal.USDC >= NEED ? "USDC" : null) : null;
  const step = !isConnected ? 0 : !coin ? 1 : 2;

  async function buy() {
    if (!wallet || !coin) return;
    setError("");
    try {
      setBusy("pricing");
      if (chainId !== 42220) await switchChainAsync({ chainId: 42220 });
      const q = await createQuote(PRACTICE_URL, coin);
      setBusy("signing");
      await pay(q, wallet);
      go(receiptPath(q.order.id));
    } catch (err: any) {
      const msg = String(err?.shortMessage ?? err?.message ?? err);
      setError(/rejected|denied/i.test(msg) ? "You cancelled the signature. Nothing was paid" : msg);
    } finally {
      setBusy("");
    }
  }

  function copyCode() {
    navigator.clipboard?.writeText(FAUCET_CODE).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    });
  }

  let action: React.ReactNode;
  let note: React.ReactNode = null;
  let after: React.ReactNode = null;

  if (step === 0) {
    if (isMiniPay) {
      action = <p className="try-note">Connecting your MiniPay wallet…</p>;
    } else {
      action = (
        <button className="btn primary btn-lg" onClick={google.start} disabled={!projectId || google.pending}>
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
            <path
              fill="currentColor"
              d="M44.5 20H24v8.5h11.8C34.7 33.9 30.1 37 24 37c-7.2 0-13-5.8-13-13s5.8-13 13-13c3.1 0 5.9 1.1 8.1 2.9l6.4-6.4C34.6 4.1 29.6 2 24 2 11.8 2 2 11.8 2 24s9.8 22 22 22c11 0 21-8 21-22 0-1.3-.2-2.7-.5-4z"
            />
          </svg>
          {google.pending ? "Opening Google…" : "Continue with Google"}
        </button>
      );
      note = (
        <p className="try-note">
          A wallet is made for you in seconds, no app needed. Or use{" "}
          <button className="inline-link" onClick={open} disabled={!projectId}>
            email or your own wallet
          </button>
          , or <a href={openInMiniPay()}>open Plug in MiniPay</a>
        </p>
      );
    }
  } else if (step === 1) {
    action = isMiniPay ? (
      <a className="btn primary btn-lg" href={MINIPAY_ADD_CASH}>
        Add cash in MiniPay
      </a>
    ) : (
      <a className="btn primary btn-lg" href={openInMiniPay()}>
        Top up with card or mobile money
      </a>
    );
    note = (
      <p className="try-note">
        {bal === null
          ? "Checking your balance…"
          : `${short(address!)} has ${(bal.USDT + bal.USDC).toFixed(2)} in dollars. ${
              isMiniPay
                ? "Add at least 0.10 with a card, bank or mobile money, then come back. This page notices"
                : "MiniPay tops up from local cards, banks and mobile money in over 60 countries, and opens Plug inside it"
            }`}
      </p>
    );
    after = (
      <details className="try-faucet">
        <summary>Testing for the hackathon? Use free test dollars</summary>
        <p>
          Claim from the hackathon faucet with this code, to <span className="mono">{short(address!)}</span>
        </p>
        <div className="try-faucet-row">
          <button className="code mono" onClick={copyCode} aria-label="Copy the faucet code">
            {copied ? "Copied" : FAUCET_CODE}
          </button>
          <a className="btn" href={FAUCET} target="_blank" rel="noreferrer">
            Open the faucet
          </a>
        </div>
      </details>
    );
  } else {
    action = (
      <button className="btn primary btn-lg" onClick={buy} disabled={!wallet || !!busy}>
        {busy === "pricing" ? "Getting the price…" : busy === "signing" ? "Sign in your wallet…" : "Buy for 0.10"}
      </button>
    );
    note = (
      <p className="try-note">
        Paying from <span className="mono">{short(address!)}</span> with {coin === "USDT" ? "USD₮" : "USDC"}. One signature, no network fee
      </p>
    );
  }

  return (
    <section className="section try" id="try">
      <div className="wrap try-grid">
        <div className="try-copy">
          <h2 className="h2">
            Try it for ten cents
            <span className="second">and watch the card get typed</span>
          </h2>
          <p className="try-lead">
            Buy from Agent Vault's practice store. Your payment is real and settles on Celo. The checkout is real too, filled by Agent Vault
            with a test card, so no card anywhere is charged.
          </p>

          <ol className="try-track" aria-label="Progress">
            {STEPS.map((s, i) => (
              <li key={s} className={i < step ? "done" : i === step ? "now" : ""} aria-current={i === step ? "step" : undefined}>
                {s}
              </li>
            ))}
          </ol>

          <div className="try-action">{action}</div>
          {note}
          {error && (
            <p className="try-error" role="alert">
              {error}
            </p>
          )}
          {after}

          <a
            className="try-sample"
            href={receiptPath(SAMPLE_ORDER)}
            onClick={(e) => {
              e.preventDefault();
              go(receiptPath(SAMPLE_ORDER));
            }}
          >
            Or open an order that already went through
          </a>
        </div>

        <figure className="try-visual">
          <PracticeCheckout />
          <figcaption>What the store gets from Plug: a token in every field, the card included. Agent Vault types the real values</figcaption>
        </figure>
      </div>
    </section>
  );
}
