import { createAppKit } from "@reown/appkit/react";
import { celo } from "@reown/appkit/networks";
import { WagmiAdapter } from "@reown/appkit-adapter-wagmi";
import { QueryClient } from "@tanstack/react-query";

// Wallets: any wallet through Reown AppKit (WalletConnect). The ones people
// on Celo actually use are listed first; everything else is one search or a QR
// scan away. Inside MiniPay the page connects to MiniPay's own wallet directly.

export const projectId = import.meta.env.VITE_REOWN_PROJECT_ID as string | undefined;

export const networks = [celo] as [typeof celo];

export const wagmiAdapter = new WagmiAdapter({
  networks,
  projectId: projectId ?? "missing-project-id",
  ssr: false,
});

export const queryClient = new QueryClient();

// WalletConnect explorer ids.
const FEATURED = [
  "ecc4036f814562b41a5268adc86270fba1365471402006302e70169465b7ac18", // Zerion
  "c57ca95b47569778a828d19178114f4db188b89b763c899ba0be274e97267d96", // MetaMask
  "d01c7758d741b363e637a817a09bcf579feae4db9f5bb16f599fdd1f66e2f974", // Valora
  "18388be9ac2d02726dbac9777c96efaac06d744b2f6d580fccdd4127a6d01fd1", // Rabby
  "4622a2b2d6af1c9844944291e5e7351a6aa24cd7b23099efac1b2fd875da31a0", // Trust
  "fd20dc426fb37566d803205b19bbc1d4096b248ac04548e3cfb6b3a38bd033aa", // Coinbase Wallet
];

export const isMiniPay = typeof window !== "undefined" && !!(window as any).ethereum?.isMiniPay;

if (projectId) {
  createAppKit({
    adapters: [wagmiAdapter],
    networks,
    defaultNetwork: celo,
    projectId,
    metadata: {
      name: "Plug",
      description: "Buy from any store, pay from your wallet.",
      url: window.location.origin,
      icons: [`${window.location.origin}/favicon.svg`],
    },
    featuredWalletIds: FEATURED,
    // Email and Google sign-in give newcomers a wallet in seconds. Reown's
    // dashboard has the final say on these; the values here are the fallback.
    features: {
      analytics: false,
      email: true,
      socials: ["google", "x", "apple", "discord", "github"],
      // Email and social sign-in first; wallets one tap below.
      emailShowWallets: false,
      swaps: false,
      onramp: false,
      history: false,
    },
    // A plain key, not a smart account: the x402 payment is an EIP-3009
    // signature that the token checks with ecrecover.
    defaultAccountTypes: { eip155: "eoa" },
    themeMode: "dark",
    themeVariables: {
      "--w3m-accent": "#fcff52",
      "--w3m-color-mix": "#0d1311",
      "--w3m-color-mix-strength": 40,
      "--w3m-font-family": "Geist Variable, Geist, system-ui, sans-serif",
      "--w3m-border-radius-master": "2px",
    },
  });
}

// The wallet modal, or a no-op when this deployment has no Reown project id
// yet, so the rest of the page still works.
import { useAppKit } from "@reown/appkit/react";
const noModal = { open: () => alert("Wallets aren't set up on this deployment yet.") };
export const useWalletModal: () => { open: () => void } = projectId
  ? () => {
      const { open } = useAppKit();
      return { open: () => void open() };
    }
  : () => noModal;

// Straight to Google sign-in, skipping the wallet list.
import { useAppKitWallet } from "@reown/appkit-wallet-button/react";
export const useGoogleSignIn: () => { start: () => void; pending: boolean; error?: string } = projectId
  ? () => {
      const w = useAppKitWallet();
      return { start: () => void w.connect("google").catch(() => {}), pending: w.isPending, error: w.error?.message };
    }
  : () => ({ start: () => alert("Wallets aren't set up on this deployment yet."), pending: false });
