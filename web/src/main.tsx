import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { useConnect, WagmiProvider } from "wagmi";
import { Agents } from "./components/Agents";
import { Buy } from "./components/Buy";
import { Footer, Nav } from "./components/Chrome";
import { Cities } from "./components/Cities";
import { Hero } from "./components/Hero";
import { Ledger } from "./components/Ledger";
import { RateStrip, useRates } from "./components/RateStrip";
import { Receipt } from "./components/Receipt";
import { TryIt } from "./components/TryIt";
import { usePath } from "./nav";
import { useReveal } from "./reveal";
import "./styles.css";
import "./page.css";
import { isMiniPay, queryClient, wagmiAdapter } from "./wallet";

// Inside MiniPay there is exactly one wallet, so connect to it straight away.
function MiniPayAutoConnect() {
  const { connect, connectors } = useConnect();
  useEffect(() => {
    if (!isMiniPay) return;
    const injected = connectors.find((c) => c.id === "injected" || c.type === "injected");
    if (injected) connect({ connector: injected });
  }, [connect, connectors]);
  return null;
}

function Home() {
  const { rates, asOf } = useRates();
  // Arriving from a receipt with a #section: scroll to it once it's rendered.
  useEffect(() => {
    if (location.hash) setTimeout(() => document.querySelector(location.hash)?.scrollIntoView(), 60);
  }, []);
  return (
    <>
      <Hero />
      <RateStrip rates={rates} asOf={asOf} />
      <TryIt />
      <Buy rates={rates} />
      <Cities rates={rates} />
      <Agents />
      <Ledger />
    </>
  );
}

function App() {
  const path = usePath();
  const receipt = path.match(/^\/o\/(ord_[a-z0-9]+)$/i)?.[1];
  useReveal(path);
  useEffect(() => {
    document.title = receipt ? `Order ${receipt} · Plug` : "Plug: buy from any store, pay from your wallet";
  }, [receipt]);
  return (
    <>
      <MiniPayAutoConnect />
      <Nav />
      <main id="top">{receipt ? <Receipt id={receipt} /> : <Home />}</main>
      <Footer />
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WagmiProvider config={wagmiAdapter.wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
);
