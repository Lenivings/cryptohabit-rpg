import { ConnectButton } from "@rainbow-me/rainbowkit";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useAccount, useAccountEffect } from "wagmi";
import GoldWallet from "./components/GoldWallet";
import { withViewTransition } from "./components/ui";
import CreateQuest from "./pages/CreateQuest";
import Inventory from "./pages/Inventory";
import JudgePanel from "./pages/JudgePanel";
import Profile from "./pages/Profile";
import QuestBoard from "./pages/QuestBoard";
import QuestDetails from "./pages/QuestDetails";
import { useWatchQuestEvents } from "./hooks/useQuests";
import WelcomeCover from "./pages/WelcomeCover";
import "./styles/app-header.css";

// порядок вкладок соответствует макету
const pages = [
  { label: "Доска квестов", Component: QuestBoard },
  { label: "Судейство", Component: JudgePanel },
  { label: "Инвентарь", Component: Inventory },
  { label: "Профиль", Component: Profile },
] as const;

type PageDefinition = (typeof pages)[number];

// переходы по ссылкам и кнопкам браузера отслеживаются по адресу;
// смена адреса (доска <-> квест) идёт с анимацией перехода экрана
function subscribeToHash(onChange: () => void) {
  const onHashChange = () => withViewTransition(onChange);
  window.addEventListener("hashchange", onHashChange);
  return () => window.removeEventListener("hashchange", onHashChange);
}

function getHash() {
  return window.location.hash;
}

export default function App() {
  const { address, isConnected, isReconnecting, chain } = useAccount();

  useWatchQuestEvents();

  // выбранная вкладка восстанавливается после обновления страницы
  const [activePage, setActivePage] = useState<PageDefinition>(() => {
    const savedPage = window.sessionStorage.getItem(
      "cryptohabit-rpg:active-page",
    );

    return pages.find((page) => page.label === savedPage) ?? pages[0];
  });
  const hash = useSyncExternalStore(subscribeToHash, getHash);

  // числовой id в адресе открывает карточку квеста
  const questMatch = /^#quest\/([1-9]\d*)$/.exec(hash);
  const questId = questMatch ? BigInt(questMatch[1]) : null;

  // экран создания открывается по отдельному адресу
  const isCreatingQuest = hash === "#quest/new";

  // экран создания относится к вкладке доски квестов
  const selectedPage = isCreatingQuest ? pages[0] : activePage;

  const selectPage = useCallback(
    (page: PageDefinition) => {
      const update = () => {
        // выбранная вкладка запоминается для возврата после обновления
        setActivePage(page);
        window.sessionStorage.setItem(
          "cryptohabit-rpg:active-page",
          page.label,
        );
      };

      // при выборе раздела закрывается карточка квеста или форма создания
      if (questId !== null || isCreatingQuest) {
        update();
        window.location.hash = "list";
      } else {
        withViewTransition(update);
      }
    },
    [questId, isCreatingQuest],
  );

  const previousWalletAddress = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!isConnected || isReconnecting || !address) return;

    // первое подключение запоминается, чтобы при f5 сохранить открытую страницу
    const previousAddress = previousWalletAddress.current;
    const currentAddress = address.toLowerCase();
    previousWalletAddress.current = currentAddress;

    // при смене кошелька открывается доска нового игрока
    if (previousAddress !== undefined && previousAddress !== currentAddress) {
      selectPage(pages[0]);
    }
  }, [address, isConnected, isReconnecting, selectPage]);

  useAccountEffect({
    onConnect({ isReconnected }) {
      // новое подключение открывает доску, прямая ссылка сохраняет квест
      if (!isReconnected && questId === null) {
        selectPage(pages[0]);
      }
    },
  });

  // пока восстанавливается кошелек без доступного адреса, обложка не нужна
  if (isReconnecting && !isConnected) {
    return <main aria-label="Восстановление подключения" aria-busy="true" />;
  }

  // до подключения выводится только обложка, без шапки и меню
  if (!isConnected) {
    return <WelcomeCover />;
  }

  let content;

  if (!chain) {
    content = <p>Переключись на сеть Hardhat, чтобы открыть разделы.</p>;
  } else if (questId !== null) {
    // карточка открывается по id из адреса страницы
    content = (
      <QuestDetails
        key={`${chain.id}:${address}:${questId}`}
        questId={questId}
        onBackToBoard={() => selectPage(pages[0])}
        onOpenInventory={() => selectPage(pages[2])}
      />
    );
  } else if (isCreatingQuest) {
    // при смене кошелька или сети форма открывается заново
    content = (
      <CreateQuest
        key={`${chain.id}:${address}`}
        onBackToBoard={() => selectPage(pages[0])}
      />
    );
  } else if (activePage.label === "Судейство") {
    content = <JudgePanel onGoToBoard={() => selectPage(pages[0])} />;
  } else if (activePage.label === "Профиль") {
    content = <Profile onOpenInventory={() => selectPage(pages[2])} />;
  } else {
    const Page = activePage.Component;
    content = <Page />;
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
                aria-pressed={page === selectedPage}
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
                // данные кошелька выводятся после инициализации
                if (!mounted || authenticationStatus === "loading") {
                  return null;
                }

                // до подключения доступна кнопка входа через кошелек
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

                // при неподдерживаемой сети можно открыть выбор сети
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
