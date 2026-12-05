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

function App() {
  const { rates, asOf } = useRates();
  return (
    <>
      <MiniPayAutoConnect />
      <Nav />
      <main id="top">
        <Hero />
        <RateStrip rates={rates} asOf={asOf} />
        <Buy rates={rates} />
        <Cities rates={rates} />
        <Agents />
        <Ledger />
      </main>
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
