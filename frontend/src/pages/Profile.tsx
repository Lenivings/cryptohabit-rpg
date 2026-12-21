import { formatUnits } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { hardhat, sepolia } from "wagmi/chains";
import { contractAddresses, goldTokenAbi } from "../config/contracts";
import {
  usePreviewRewards,
  useProgressLimits,
  useStats,
  useWatchPlayerStats,
} from "../hooks/useStats";
import "../styles/profile.css";
import { GlitchTitle } from "../components/ui";

const profileAttributes = [
  "Дисциплина",
  "Фокус",
  "Сила воли",
  "Кодинг",
  "Мудрость",
  "Энергия",
];

type ProfileProps = {
  onOpenInventory: () => void;
};

export default function Profile({ onOpenInventory }: ProfileProps) {
  const { address, chainId } = useAccount();

  // баланс читается из того же контракта, что и в шапке
  const goldTokenAddress =
    chainId === hardhat.id || chainId === sepolia.id
      ? contractAddresses[chainId].goldToken
      : undefined;

  const { data: goldBalance } = useReadContract({
    address: goldTokenAddress,
    abi: goldTokenAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId,
    query: { enabled: Boolean(address && goldTokenAddress) },
  });

  let goldLabel = "—";

  if (goldBalance !== undefined) {
    const [whole, fraction] = formatUnits(goldBalance, 18).split(".");
    goldLabel = new Intl.NumberFormat("ru-RU").format(BigInt(whole));

    if (fraction) {
      goldLabel += `,${fraction}`;
    }
  }
  const statsQuery = useStats();
  const previewQuery = usePreviewRewards();
  const limits = useProgressLimits();

  // после изменения характеристик заново загружаются данные и прогноз
  useWatchPlayerStats(() => {
    void statsQuery.refetch();
    void previewQuery.refetch();
  });

  const { data: stats } = statsQuery;
  const { data: preview } = previewQuery;
  const { xpPerLevel, maxHp } = limits;

  // шкалы доступны после загрузки характеристик и пределов
  const canShowStats =
    stats !== undefined &&
    xpPerLevel !== undefined &&
    xpPerLevel > 0n &&
    maxHp !== undefined &&
    maxHp > 0n;
  const isStatsLoading = statsQuery.isLoading || limits.isLoading;
  const isStatsError = statsQuery.isError || limits.isError;

  // полоса показывает только опыт внутри текущего уровня
  const levelXp = canShowStats ? stats.xp % xpPerLevel : 0n;
  // подсказка подсвечивается, если осталось меньше 30 процентов HP
  const isLowHp = canShowStats && stats.hp * 100n < maxHp * 30n;
  const shortAddress = address
    ? `${address.slice(0, 4)}…${address.slice(-4)}`
    : undefined;

  return (
    <section className="profile">
      <GlitchTitle className="profile__title">Профиль</GlitchTitle>

      <section className="profile-progress" aria-label="Опыт и здоровье">
        {!canShowStats && (
          <p className="profile-progress__hint" role="status">
            {isStatsError
              ? "Не удалось загрузить характеристики."
              : isStatsLoading
                ? "Загружаем характеристики..."
                : "Характеристики доступны в сети Hardhat."}
          </p>
        )}

        {canShowStats && (
          <>
            <header className="profile-progress__identity">
              <div className="profile-progress__avatar">
                <img
                  src={`${import.meta.env.BASE_URL}metadata/images/5.png`}
                  alt=""
                  width={80}
                  height={80}
                />
              </div>

              <div className="profile-progress__name">
                <strong className="profile-progress__level">
                  Ур. {stats.level.toString()}
                </strong>

                {shortAddress && (
                  <span className="profile-progress__address" title={address}>
                    {shortAddress}
                  </span>
                )}

                <span className="profile-progress__rank">Страж привычек</span>
              </div>
            </header>

            <div className="profile-progress__row" data-stat="xp">
              <div className="profile-progress__labels">
                <span id="profile-xp-label">XP</span>
                <span className="profile-progress__value">
                  {levelXp.toString()} / {xpPerLevel.toString()} до ур.{" "}
                  {(stats.level + 1n).toString()}
                </span>
              </div>

              <progress
                className="profile-progress__bar"
                aria-labelledby="profile-xp-label"
                value={Number(levelXp)}
                max={Number(xpPerLevel)}
              />

              {preview && (
                <p className="profile-progress__hint">
                  Сейчас за успех{" "}
                  <strong data-tone="success">
                    +{preview.rewardXP.toString()} XP
                  </strong>
                  {", за провал "}
                  <strong data-tone="danger">
                    {preview.penaltyXP > 0n ? "−" : ""}
                    {preview.penaltyXP.toString()} XP
                  </strong>
                </p>
              )}
              {!preview && previewQuery.isLoading && (
                <p className="profile-progress__hint">Загружаем прогноз...</p>
              )}
              {!preview && previewQuery.isError && (
                <p className="profile-progress__hint">
                  Не удалось загрузить прогноз.
                </p>
              )}
            </div>

            <div className="profile-progress__row" data-stat="hp">
              <div className="profile-progress__labels">
                <span id="profile-hp-label">HP</span>
                <span className="profile-progress__value">
                  {stats.hp.toString()} / {maxHp.toString()}
                </span>
              </div>

              <progress
                className="profile-progress__bar"
                aria-labelledby="profile-hp-label"
                aria-describedby="profile-hp-hint"
                value={Number(stats.hp)}
                max={Number(maxHp)}
              />

              <p id="profile-hp-hint" className="profile-progress__hint">
                {isLowHp ? (
                  <>
                    <span data-tone="danger">
                      Мало здоровья — меньше опыта.
                    </span>{" "}
                    Выполни квест, чтобы восстановить HP.
                  </>
                ) : (
                  "Мало здоровья - меньше опыта. Успех +10 HP, провал −20 HP"
                )}
              </p>
            </div>
          </>
        )}

        <section
          className="profile-attributes"
          aria-labelledby="profile-attributes-title"
        >
          <h2 id="profile-attributes-title">Характеристики</h2>

          <ul className="profile-attributes__list">
            {profileAttributes.map((label) => (
              <li className="profile-attributes__row" key={label}>
                <span>{label}</span>
                <progress
                  className="profile-attributes__bar"
                  value={0}
                  max={1}
                  aria-hidden="true"
                />
                <span className="profile-attributes__value">0</span>
              </li>
            ))}
          </ul>

          <p className="profile-progress__hint">
            Сумма статов всех твоих предметов.
          </p>
        </section>
      </section>
      <div className="profile__side">
        <dl className="profile-stats" aria-label="Статистика профиля">
          <div className="profile-stats__tile">
            <dt>Квестов</dt>
            <dd>0</dd>
          </div>

          <div className="profile-stats__tile">
            <dt>Успешно</dt>
            <dd data-tone="success">0</dd>
          </div>

          <div className="profile-stats__tile">
            <dt>Предметов</dt>
            <dd data-tone="items">0</dd>
          </div>

          <div className="profile-stats__tile">
            <dt>GOLD</dt>
            <dd data-tone="gold">{goldLabel}</dd>
          </div>
        </dl>
        <section
          className="profile-recent"
          aria-labelledby="profile-recent-title"
        >
          <header className="profile-recent__header">
            <h2 id="profile-recent-title">Последние предметы</h2>

            <button
              className="profile-recent__link"
              type="button"
              onClick={onOpenInventory}
            >
              Весь инвентарь <span aria-hidden="true">→</span>
            </button>
          </header>

          <p className="profile-progress__hint">
            Пока нет полученных предметов.
          </p>
        </section>

        <section
          className="profile-history"
          aria-labelledby="profile-history-title"
        >
          <h2 id="profile-history-title">История квестов</h2>

          <p className="profile-progress__hint">
            Пока нет завершённых квестов.
          </p>
        </section>
      </div>
    </section>
  );
}
