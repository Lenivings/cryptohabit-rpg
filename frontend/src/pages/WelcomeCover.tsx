import { ConnectButton } from "@rainbow-me/rainbowkit";
import { Button, GlitchTitle } from "../components/ui";
import { useEffect, useState } from "react";
import "../styles/welcome-cover.css";

// предметы идут слева направо в порядке из макета
const coverItems = [
  { id: 1, name: "Зелье", rarity: "common" },
  { id: 12, name: "Визор", rarity: "rare" },
  { id: 17, name: "Щит", rarity: "epic" },
  { id: 14, name: "Наушники", rarity: "rare" },
  { id: 7, name: "Том", rarity: "common" },
];

type InjectedWallet = {
  isMetaMask?: boolean;
  providers?: Array<{ isMetaMask?: boolean }>;
};

// проверяем обычное подключение расширения и список доступных кошельков
function hasInjectedMetaMask() {
  const ethereum: InjectedWallet | undefined = (
    window as Window & { ethereum?: InjectedWallet }
  ).ethereum;

  return Boolean(
    ethereum?.isMetaMask ||
    ethereum?.providers?.some((provider) => provider.isMetaMask),
  );
}

// приветственный экран показывается вместо разделов до подключения кошелька
export default function WelcomeCover() {
  const [hasMetaMask, setHasMetaMask] = useState(hasInjectedMetaMask);

  useEffect(() => {
    // кошелек может сообщить о себе после загрузки страницы
    function handleProvider(event: Event) {
      const { detail } = event as CustomEvent<{ info?: { rdns?: string } }>;

      if (detail?.info?.rdns === "io.metamask") {
        setHasMetaMask(true);
      }
    }

    function handleInitialization() {
      if (hasInjectedMetaMask()) {
        setHasMetaMask(true);
      }
    }

    window.addEventListener("eip6963:announceProvider", handleProvider);
    window.addEventListener("ethereum#initialized", handleInitialization);
    window.dispatchEvent(new Event("eip6963:requestProvider"));

    return () => {
      window.removeEventListener("eip6963:announceProvider", handleProvider);
      window.removeEventListener("ethereum#initialized", handleInitialization);
    };
  }, []);

  // rainbowkit открывает то же окно выбора кошелька, что и кнопка в шапке
  return (
    <main className="welcome-cover" aria-labelledby="welcome-cover-title">
      <div className="welcome-cover__content">
        <p className="welcome-cover__prompt">
          Подключи кошелёк, чтобы вступить в гильдию
        </p>

        <GlitchTitle id="welcome-cover-title" className="welcome-cover__title">
          CryptoHabitRPG
        </GlitchTitle>

        <p className="welcome-cover__tagline">
          Твои <span className="welcome-cover__habit">привычки</span>. Твоя{" "}
          <span className="welcome-cover__stake">ставка</span>. Твой{" "}
          <span className="welcome-cover__loot">лут</span>.
        </p>

        <ul className="welcome-cover__items" aria-label="Предметы гильдии">
          {coverItems.map(({ id, name, rarity }) => (
            <li
              key={id}
              className="welcome-cover__item"
              data-rarity={rarity}
              data-raised={id === 17 ? "true" : undefined}
            >
              <img
                src={`${import.meta.env.BASE_URL}metadata/images/${id}.png`}
                alt={name}
              />
            </li>
          ))}
        </ul>

        {hasMetaMask ? (
          <ConnectButton.Custom>
            {({ mounted, openConnectModal }) => (
              <Button
                className="welcome-cover__connect"
                variant="primary"
                onClick={openConnectModal}
                disabled={!mounted}
              >
                Подключить кошелёк
              </Button>
            )}
          </ConnectButton.Custom>
        ) : (
          <Button
            className="welcome-cover__connect"
            variant="primary"
            href="https://metamask.io/download/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Установить MetaMask
          </Button>
        )}
      </div>
    </main>
  );
}
