import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useState, useSyncExternalStore } from "react";
import { useAccount } from "wagmi";
import GoldWallet from "./components/GoldWallet";
import Inventory from "./pages/Inventory";
import JudgePanel from "./pages/JudgePanel";
import Profile from "./pages/Profile";
import QuestBoard from "./pages/QuestBoard";
import QuestDetails from "./pages/QuestDetails";
import "./styles/app-header.css";

// порядок вкладок соответствует макету
const pages = [
  { label: "Доска квестов", Component: QuestBoard },
  { label: "Судейство", Component: JudgePanel },
  { label: "Инвентарь", Component: Inventory },
  { label: "Профиль", Component: Profile },
] as const;

type PageDefinition = (typeof pages)[number];

// переходы по ссылкам и кнопкам браузера отслеживаются по адресу
function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function getHash() {
  return window.location.hash;
}

export default function App() {
  const { address, isConnected, chain } = useAccount();
  const [activePage, setActivePage] = useState<PageDefinition>(() => {
    const savedPage = window.sessionStorage.getItem(
      "cryptohabit-rpg:active-page",
    );

    return pages.find((page) => page.label === savedPage) ?? pages[0];
  });
  const hash = useSyncExternalStore(subscribeToHash, getHash);

  // выбранная вкладка запоминается для возврата из квеста
  const questMatch = /^#quest\/([1-9]\d*)$/.exec(hash);
  const questId = questMatch ? BigInt(questMatch[1]) : null;

  function selectPage(page: PageDefinition) {
    setActivePage(page);
    window.sessionStorage.setItem("cryptohabit-rpg:active-page", page.label);

    // при выборе раздела из адресной строки убирается id открытого квеста
    if (questId !== null) window.location.hash = "list";
  }

  let content = <p>Подключи кошелёк, чтобы вступить в гильдию</p>;

  if (isConnected) {
    if (!chain) {
      content = <p>Выбери Sepolia или Hardhat, чтобы открыть разделы</p>;
    } else if (questId !== null) {
      content = (
        <QuestDetails
          key={`${chain.id}:${address}:${questId}`}
          questId={questId}
          onBackToBoard={() => selectPage(pages[0])}
        />
      );
    } else if (activePage.label === "Судейство") {
      // кнопка в пустом списке использует тот же переход, что и верхнее меню
      content = <JudgePanel onGoToBoard={() => selectPage(pages[0])} />;
    } else {
      const Page = activePage.Component;
      content = <Page />;
    }
  }

  return (
    <>
      <header className="app-header">
        <div className="app-header__inner">
          <button
            className="app-header__brand"
            type="button"
            onClick={() => selectPage(pages[0])}
          >
            CryptoHabitRPG
          </button>

          <nav className="app-header__nav" aria-label="Разделы проекта">
            {/* активная вкладка выделяется и на странице открытого квеста */}
            {pages.map((page) => (
              <button
                key={page.label}
                type="button"
                aria-pressed={page === activePage}
                onClick={() => selectPage(page)}
              >
                {page.label}
              </button>
            ))}
          </nav>

          <div className="app-header__wallet">
            <ConnectButton.Custom>
              {({
                account,
                chain,
                mounted,
                authenticationStatus,
                openConnectModal,
                openChainModal,
                openAccountModal,
              }) => {
                if (!mounted || authenticationStatus === "loading") return null;

                if (
                  !account ||
                  !chain ||
                  authenticationStatus === "unauthenticated"
                ) {
                  return (
                    <button
                      className="app-header__wallet-button"
                      type="button"
                      onClick={openConnectModal}
                    >
                      Подключить кошелёк
                    </button>
                  );
                }

                if (chain.unsupported) {
                  return (
                    <button
                      className="app-header__wallet-button app-header__wallet-button--error"
                      type="button"
                      onClick={openChainModal}
                    >
                      Сменить сеть
                    </button>
                  );
                }

                // в шапке показывается сокращенный адрес подключенного кошелька
                const walletLabel = `${account.address.slice(0, 4)}…${account.address.slice(-4)}`;
                const networkLabel = `Выбрать сеть. Текущая сеть: ${chain.name ?? chain.id}`;

                return (
                  <>
                    <GoldWallet key={`${chain.id}:${account.address}`} />

                    <button
                      className="app-header__wallet-button app-header__network-button"
                      type="button"
                      onClick={openChainModal}
                      aria-label={networkLabel}
                      title={networkLabel}
                    >
                      {chain.iconUrl ? (
                        <img src={chain.iconUrl} alt="" />
                      ) : (
                        "Сеть"
                      )}
                    </button>

                    <button
                      className="app-header__wallet-button"
                      type="button"
                      onClick={openAccountModal}
                      aria-label={`Открыть меню кошелька ${walletLabel}`}
                      title={account.address}
                    >
                      {walletLabel}
                    </button>
                  </>
                );
              }}
            </ConnectButton.Custom>
          </div>
        </div>
      </header>

      <main>{content}</main>
    </>
  );
}
