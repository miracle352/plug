import { useEffect, useRef, useState } from "react";
import { useAccount, useDisconnect } from "wagmi";
import { animateCanvas, drawRosette } from "../guilloche";
import { isMiniPay, projectId, useWalletModal } from "../wallet";

export function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const { open } = useWalletModal();
  const { address, isConnected } = useAccount();
  const { disconnect } = useDisconnect();
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !(e.target as HTMLElement).closest(".acct") && setMenu(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("click", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", esc);
    };
  }, [menu]);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 40);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <nav className={`nav${scrolled ? " scrolled" : ""}`} aria-label="Main">
      <div className="wrap">
        <a className="brand" href="/#top" aria-label="Plug home">
          <svg width="22" height="22" viewBox="0 0 64 64" aria-hidden>
            <circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" strokeWidth="3.5" />
            <circle cx="32" cy="32" r="12" fill="none" stroke="#3e5a50" strokeWidth="3" />
            <rect x="28" y="2" width="8" height="15" rx="2.5" fill="#fcff52" />
          </svg>
          plug
        </a>
        <div className="nav-links">
          <a href="/#try">Try it</a>
          <a href="/#buy">Buy</a>
          <a href="/#how">How it works</a>
          <a href="/#agents">For agents</a>
          <a href="/#ledger">Orders</a>
        </div>
        {/* Inside MiniPay the wallet is already connected: show it, no button. */}
        {isMiniPay ? (
          address && <span className="mono nav-addr">{`${address.slice(0, 6)}…${address.slice(-4)}`}</span>
        ) : isConnected && address ? (
          <div className="acct">
            <button className="btn" aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu((m) => !m)}>
              <span className="mono">{`${address.slice(0, 6)}…${address.slice(-4)}`}</span>
            </button>
            {menu && (
              <div className="acct-menu" role="menu">
                <button role="menuitem" onClick={() => { setMenu(false); open(); }}>Wallet details</button>
                <button role="menuitem" onClick={() => { setMenu(false); navigator.clipboard?.writeText(address); }}>Copy address</button>
                <button role="menuitem" onClick={() => { setMenu(false); disconnect(); }}>Disconnect</button>
              </div>
            )}
          </div>
        ) : (
          <button className="btn" onClick={() => open()} disabled={!projectId}>
            Connect wallet
          </button>
        )}
      </div>
    </nav>
  );
}

export function Footer() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvas.current) return;
    return animateCanvas(canvas.current, (ctx, w, h, t) =>
      drawRosette(
        ctx,
        w,
        h,
        [
          { R: 90, r: 11, d: 40, copies: 5, spread: 0.05, scale: 2.4, color: "rgba(62,90,80,0.55)", width: 0.6 },
          { R: 52, r: -9, d: 26, copies: 4, spread: 0.07, scale: 1.6, color: "rgba(231,228,216,0.16)", width: 0.5 },
        ],
        t * 0.03,
        [0.5, 0.62],
      ),
    );
  }, []);
  return (
    <footer className="footer">
      <div className="wrap footer-grid">
        <p className="footer-line serif">Built on Celo for Agents Open for Business.</p>
        <ul className="footer-links">
          <li><a href="https://github.com/miracle352/plug" target="_blank" rel="noreferrer">Source code</a></li>
          <li><a href="https://8004scan.io/agents/celo/10240" target="_blank" rel="noreferrer">Agent 10240 on ERC-8004</a></li>
          <li><a href="https://x402.celo.org" target="_blank" rel="noreferrer">x402 on Celo</a></li>
          <li><a href="https://app.textilecredit.com" target="_blank" rel="noreferrer">Textile FX</a></li>
          <li><a href="https://agentvault.io" target="_blank" rel="noreferrer">Agent Vault</a></li>
        </ul>
      </div>
      <div className="wordmark" aria-hidden>
        <canvas ref={canvas} />
        <span className="serif">plug</span>
      </div>
    </footer>
  );
}
