import { useEffect, useRef, useState } from "react";

// For agent builders: the one-line MCP setup and a replay of an agent using it.

const SETUP = `claude mcp add plug \\
  -e PLUG_URL=${typeof window !== "undefined" ? window.location.origin : "https://plug"} \\
  -e PLUG_BUYER_KEY=0x… \\
  -e PLUG_EMAIL=you@example.com \\
  -e PLUG_AGENT_ID=1234 \\
  -- npx tsx src/mcp.ts`;

const REPLAY: { who: "you" | "agent" | "tool"; text: string }[] = [
  { who: "you", text: "Buy me the field notebook on that Shopify store, pay in pesos." },
  { who: "tool", text: "plug_quote  →  Field notebook, $4.00  ·  pay 7,632.40 wARS  ·  holds 10 min" },
  { who: "agent", text: "It's $4.00, which is 7,632.40 wARS with Plug's fee and a refundable rate buffer. Go ahead?" },
  { who: "you", text: "Yes." },
  { who: "tool", text: "plug_pay  →  paid over x402  ·  tx 0x8c1f…a4e2" },
  { who: "tool", text: "plug_order  →  bought  ·  Textile FX 0x51d0…09bb  ·  change 52.10 wARS returned" },
  { who: "agent", text: "Done. The receipt is in your inbox and the unused 52.10 wARS is back in your wallet." },
];

export function Agents() {
  const [shown, setShown] = useState(0);
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // Play the replay once, when it scrolls into view.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(REPLAY.length);
      return;
    }
    let timer = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      let i = 0;
      const step = () => {
        setShown(++i);
        if (i < REPLAY.length) timer = window.setTimeout(step, REPLAY[i].who === "tool" ? 900 : 1500);
      };
      timer = window.setTimeout(step, 400);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => {
      io.disconnect();
      clearTimeout(timer);
    };
  }, []);

  return (
    <section className="section agents" id="agents">
      <div className="wrap agents-grid">
        <div className="agents-copy">
          <h2 className="h2">
            Your agent can't hold a card.
            <span className="second">It can hold a wallet.</span>
          </h2>
          <p className="lead">
            Plug gives any MCP agent three tools: price a link, pay for it over x402, and follow the order. If the agent has an
            ERC-8004 identity, Plug only accepts payment from that agent's own wallet.
          </p>
          <div className="setup">
            <pre className="mono">{SETUP}</pre>
            <button
              className="btn"
              onClick={() => navigator.clipboard.writeText(SETUP).then(() => setCopied(true))}
              aria-live="polite"
            >
              {copied ? "Copied" : "Copy setup"}
            </button>
          </div>
          <p className="mute small">
            Plug runs as ERC-8004 agent <a href="https://8004scan.io/agents/celo/10240" target="_blank" rel="noreferrer">10240</a> on Celo, with
            its code <a href="https://github.com/miracle352/plug" target="_blank" rel="noreferrer">on GitHub</a>.
          </p>
        </div>

        <div className="replay" ref={box} aria-label="Example of an agent buying through Plug">
          <div className="replay-bar">
            <span />
            <span />
            <span />
            <em>Example session</em>
          </div>
          <ol>
            {REPLAY.slice(0, shown).map((l, i) => (
              <li key={i} className={`line ${l.who}`}>
                <span className="who">{l.who === "you" ? "You" : l.who === "agent" ? "Agent" : "Tool"}</span>
                <span className={l.who === "tool" ? "mono" : ""}>{l.text}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
