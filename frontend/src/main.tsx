import {
  RainbowKitProvider,
  darkTheme,
  lightTheme,
} from "@rainbow-me/rainbowkit";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { WagmiProvider } from "wagmi";
import "@rainbow-me/rainbowkit/styles.css";
import "@fontsource-variable/tektur/wght.css";
import "@fontsource/press-start-2p";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/manrope";
import "./index.css";
import App from "./App.tsx";
import { wagmiConfig } from "./config/wagmi";

const queryClient = new QueryClient();

// акцент кошелька совпадает с цветом ссылок в темной теме
const darkWalletTheme = darkTheme({
  accentColor: "#3df5ff",
  accentColorForeground: "#0b0a14",
  borderRadius: "small",
});

// фон и текст кнопок подбираются под цвета шапки
const walletTheme = {
  lightMode: lightTheme(),
  darkMode: {
    ...darkWalletTheme,
    colors: {
      ...darkWalletTheme.colors,
      connectButtonBackground: "#0b0a14",
      connectButtonInnerBackground: "#15132a",
      connectButtonText: "#edebff",
    },
  },
};

// провайдеры дают всему приложению доступ к кошельку и данным
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider theme={walletTheme}>
          <App />
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
);
