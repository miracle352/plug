import { useEffect, useState } from "react";
import { useAccount, useSwitchChain, useWalletClient } from "wagmi";
import { createQuote, dollarBalances, pay, PRACTICE_URL, SAMPLE_ORDER } from "../api";
import { go, receiptPath } from "../nav";
import { isMiniPay, projectId, useGoogleSignIn, useWalletModal } from "../wallet";

// The 30-second trial: buy from Agent Vault's practice store for ten cents.
// The payment is real (Celo mainnet, x402); the store is a practice one and
// Agent Vault types a test card, so nothing is charged on any card.

const FAUCET = "https://app.faucetdrops.io";
// MiniPay tops up from local cards, banks and mobile money.
const MINIPAY_ADD_CASH = "https://link.minipay.xyz/add_cash?tokens=USDT,USDC";
const openInMiniPay = () => `https://link.minipay.xyz/browse?url=${encodeURIComponent(`${location.origin}/#try`)}`;
const FAUCET_CODE = "QXO4ND";
const NEED = 0.1;

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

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

  // Keep the balance fresh while someone is off claiming from the faucet.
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
  const funded = !!coin;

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
      setError(/rejected|denied/i.test(msg) ? "You cancelled the signature. Nothing was paid." : msg);
    } finally {
      setBusy("");
    }
  }

  function copyCode() {
    navigator.clipboard?.writeText(FAUCET_CODE).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }

  return (
    <section className="section try" id="try">
      <div className="wrap try-grid">
        <div className="try-copy">
          <h2 className="h2">
            Try it with ten cents.
            <span className="second">Watch a store get paid.</span>
          </h2>
          <p>
            Buy from Agent Vault's practice store. Your payment is real and settles on Celo; the checkout is real too, typed by Agent
            Vault with a test card, so no card anywhere gets charged. It takes about a minute, and you can share the receipt.
          </p>
          <p className="try-sample">
            <a
              className="btn"
              href={receiptPath(SAMPLE_ORDER)}
              onClick={(e) => {
                e.preventDefault();
                go(receiptPath(SAMPLE_ORDER));
              }}
            >
              See a finished order first
            </a>
          </p>
        </div>

        <ol className="try-steps">
          <li className={`try-step${isConnected ? " done" : " now"}`}>
            <span className="try-n">1</span>
            <div>
              <h3>Get a wallet</h3>
              {isConnected && address ? (
                <p>
                  Connected as <span className="mono">{short(address)}</span>.
                </p>
              ) : (
                <>
                  <p>
                    {isMiniPay
                      ? "You're in MiniPay, so your wallet connects by itself."
                      : "New to this? Continue with Google or your email and you'll have one in seconds. Already have Zerion, MetaMask or MiniPay? Use that."}
                  </p>
                  {!isMiniPay && (
                    <div className="try-connect">
                      <button className="btn primary" onClick={google.start} disabled={!projectId || google.pending}>
                        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
                          <path fill="#161a08" d="M44.5 20H24v8.5h11.8C34.7 33.9 30.1 37 24 37c-7.2 0-13-5.8-13-13s5.8-13 13-13c3.1 0 5.9 1.1 8.1 2.9l6.4-6.4C34.6 4.1 29.6 2 24 2 11.8 2 2 11.8 2 24s9.8 22 22 22c11 0 21-8 21-22 0-1.3-.2-2.7-.5-4z" />
                        </svg>
                        {google.pending ? "Opening Google…" : "Continue with Google"}
                      </button>
                      <button className="btn" onClick={open} disabled={!projectId}>
                        Email or another wallet
                      </button>
                    </div>
                  )}
                  {!isMiniPay && (
                    <p className="try-alt">
                      Have MiniPay? <a href={openInMiniPay()}>Open Plug there</a> and skip this step.
                    </p>
                  )}
                </>
              )}
            </div>
          </li>

          <li className={`try-step${!isConnected ? "" : funded ? " done" : " now"}`}>
            <span className="try-n">2</span>
            <div>
              <h3>Have 10 cents in dollars</h3>
              {!isConnected ? (
                <p>0.10 USD₮ or USDC on Celo. No CELO needed for gas.</p>
              ) : bal === null ? (
                <p>Checking your balance…</p>
              ) : funded ? (
                <p>
                  You have {(coin === "USDT" ? bal.USDT : bal.USDC).toFixed(2)} {coin === "USDT" ? "USD₮" : "USDC"}. That's enough.
                </p>
              ) : (
                <>
                  {isMiniPay ? (
                    <>
                      <p>Top up with your card, bank or mobile money in MiniPay, then come back. This page notices when it lands.</p>
                      <a className="btn primary" href={MINIPAY_ADD_CASH}>
                        Add cash
                      </a>
                    </>
                  ) : (
                    <>
                      <p>
                        The easiest way is MiniPay, a dollar wallet that tops up from local cards, banks and mobile money in over 60
                        countries. This opens Plug inside it.
                      </p>
                      <a className="btn primary" href={openInMiniPay()}>
                        Top up with card or mobile money
                      </a>
                    </>
                  )}
                  <details className="try-faucet">
                    <summary>Testing for the hackathon? Get free test dollars instead</summary>
                    <p>
                      Claim from the hackathon faucet with this code, sent to <span className="mono">{address && short(address)}</span>.
                    </p>
                    <div className="try-faucet-row">
                      <button className="code mono" onClick={copyCode} title="Copy the code">
                        {copied ? "Copied" : FAUCET_CODE}
                      </button>
                      <a className="btn" href={FAUCET} target="_blank" rel="noreferrer">
                        Open the faucet
                      </a>
                    </div>
                  </details>
                </>
              )}
            </div>
          </li>

          <li className={`try-step${funded ? " now" : ""}`}>
            <span className="try-n">3</span>
            <div>
              <h3>Buy it</h3>
              <p>You sign once. Celo's facilitator settles it, and you land on your live receipt.</p>
              <button className="btn primary" onClick={buy} disabled={!funded || !wallet || !!busy}>
                {busy === "pricing" ? "Getting the price…" : busy === "signing" ? "Sign in your wallet…" : "Buy for 0.10"}
              </button>
              {error && (
                <p className="try-error" role="alert">
                  {error}
                </p>
              )}
            </div>
          </li>
        </ol>
      </div>
    </section>
  );
}
