import { formatUnits } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { hardhat, sepolia } from "wagmi/chains";
import { contractAddresses, goldTokenAbi } from "../config/contracts";
import { useItemAwards, useOwnedItems } from "../hooks/useOwnedItems";
import { useQuests } from "../hooks/useQuests";
import {
  usePreviewRewards,
  useProgressLimits,
  useStats,
  useWatchPlayerStats,
} from "../hooks/useStats";
import "../styles/profile.css";
import { questCategoryLabels, questStatuses } from "../types/quest";
import { GlitchTitle, StatusBadge } from "../components/ui";
import { useProfileQuestHistory } from "../hooks/useQuestProgressResult";

// характеристики выводятся в порядке, заданном в макете профиля
const profileAttributes = [
  "Дисциплина",
  "Фокус",
  "Сила воли",
  "Кодинг",
  "Мудрость",
  "Энергия",
];

// знак зависит от изменения, а GOLD сохраняет дробную часть
function formatHistoryChange(
  value: bigint | undefined,
  unit: "XP" | "HP" | "GOLD",
) {
  if (value === undefined) return "—";

  const magnitude = value < 0n ? -value : value;
  const amount =
    unit === "GOLD"
      ? formatUnits(magnitude, 18).replace(".", ",")
      : magnitude.toString();
  const sign = value > 0n ? "+" : value < 0n ? "−" : "";

  return `${sign}${amount} ${unit}`;
}

// звание определяется текущим уровнем из характеристик игрока
function getProfileRank(level: bigint) {
  if (level >= 10n) return "Мастер гильдии";
  if (level >= 5n) return "Страж привычек";
  if (level >= 2n) return "Искатель";

  return "Новичок";
}

// больший приоритет получает более редкий предмет
const avatarRarityPriority = { common: 1, rare: 2, epic: 3 };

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

  // целая и дробная части форматируются отдельно, чтобы сохранить точность суммы
  let goldLabel = "—";

  if (goldBalance !== undefined) {
    const [whole, fraction] = formatUnits(goldBalance, 18).split(".");
    goldLabel = new Intl.NumberFormat("ru-RU").format(BigInt(whole));

    if (fraction) {
      goldLabel += `.${fraction}`;
    }
  }

  // текущие характеристики, прогноз и пределы шкал читаются из контракта
  const statsQuery = useStats();
  const previewQuery = usePreviewRewards();
  const limits = useProgressLimits();

  // для статистики профиля берутся квесты, созданные самим игроком
  const { data: quests } = useQuests("player");

  const historyQuery = useProfileQuestHistory(quests);
  const history = historyQuery.data ?? [];

  // инвентарь дает текущие остатки, а события наград - порядок получения
  const { owned, counts, isLoaded: areItemsLoaded } = useOwnedItems();

  // для аватара подходят только предметы, уже открытые в инвентаре
  const avatarItem = owned
    .filter((item) => !item.isNew)
    .sort((first, second) => {
      // сначала сравнивается редкость, при равенстве выбирается больший id
      const rarityDifference =
        avatarRarityPriority[second.rarity] -
        avatarRarityPriority[first.rarity];

      return rarityDifference || second.id - first.id;
    })[0];

  const { data: itemAwards, isError: hasItemAwardsError } = useItemAwards();

  // события уже отсортированы от новых к старым, Set убирает повторные выдачи
  const recentItemIds = [
    ...new Set((itemAwards ?? []).map(({ args }) => Number(args.itemId))),
  ];

  // список последних наград включает и закрытые карточки
  const ownedItemsById = new Map(owned.map((item) => [item.id, item] as const));

  // в профиле показываются до четырех последних видов предметов из инвентаря
  const recentItems = recentItemIds
    .flatMap((id) => {
      const item = ownedItemsById.get(id);
      return item ? [item] : [];
    })
    .slice(0, 4);

  // в плитке успехов учитываются только квесты со статусом выполнен
  const completedQuestCount = quests?.filter(
    ({ quest }) => quest.status === questStatuses.Completed,
  ).length;

  // бонус каждого предмета умножается на количество его экземпляров
  const attributeTotals = new Map<string, number>();

  for (const item of owned) {
    const count = Number(counts.get(item.id) ?? 0n);

    for (const { label, value } of item.stats) {
      const currentTotal = attributeTotals.get(label) ?? 0;
      attributeTotals.set(label, currentTotal + value * count);
    }
  }

  // общая шкала позволяет сравнивать характеристики между собой
  // минимум 16 сохраняет пропорции полос при небольших бонусах
  const attributeBarMax = Math.max(
    16,
    ...profileAttributes.map((label) => attributeTotals.get(label) ?? 0),
  );

  // после StatsChanged профиль заново читает характеристики и прогноз награды
  useWatchPlayerStats(() => {
    void statsQuery.refetch();
    void previewQuery.refetch();
  });

  const { data: stats } = statsQuery;
  const { data: preview } = previewQuery;
  const { xpPerLevel, maxHp } = limits;

  // шкалы выводятся после загрузки значений и их пределов
  const canShowStats =
    stats !== undefined &&
    xpPerLevel !== undefined &&
    xpPerLevel > 0n &&
    maxHp !== undefined &&
    maxHp > 0n;
  const isStatsLoading = statsQuery.isLoading || limits.isLoading;
  const isStatsError = statsQuery.isError || limits.isError;

  // для полоски XP нужен остаток опыта внутри текущего уровня
  const levelXp = canShowStats ? stats.xp % xpPerLevel : 0n;

  // подсказка о здоровье выделяется, если осталось меньше 30 процентов HP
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
              <div
                className="profile-progress__avatar"
                data-rarity={avatarItem?.rarity}
              >
                {avatarItem ? (
                  <img
                    src={avatarItem.image}
                    alt={avatarItem.name}
                    width={80}
                    height={80}
                  />
                ) : (
                  <span className="profile-progress__avatar-placeholder">
                    ?
                  </span>
                )}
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

                <span className="profile-progress__rank">
                  {getProfileRank(stats.level)}
                </span>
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

              {/* прогноз показывает XP для текущего уровня и здоровья игрока */}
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
            {profileAttributes.map((label) => {
              // после загрузки ноль означает, что у предметов нет такого бонуса
              const total = attributeTotals.get(label) ?? 0;

              return (
                <li className="profile-attributes__row" key={label}>
                  <span>{label}</span>
                  <progress
                    className="profile-attributes__bar"
                    value={total}
                    max={attributeBarMax}
                    aria-hidden="true"
                  />
                  <span className="profile-attributes__value">
                    {areItemsLoaded ? total : "—"}
                  </span>
                </li>
              );
            })}
          </ul>

          <p className="profile-progress__hint">
            Сумма статов всех твоих предметов.
          </p>
        </section>
      </section>

      <div className="profile__side">
        {/* до загрузки счетчиков показывается прочерк */}
        <dl className="profile-stats" aria-label="Статистика профиля">
          <div className="profile-stats__tile">
            <dt>Квестов</dt>
            <dd>{quests?.length ?? "—"}</dd>
          </div>

          <div className="profile-stats__tile">
            <dt>Успешно</dt>
            <dd data-tone="success">{completedQuestCount ?? "—"}</dd>
          </div>

          <div className="profile-stats__tile">
            <dt>Предметов</dt>
            <dd data-tone="items">{areItemsLoaded ? owned.length : "—"}</dd>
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

          {/* пустой список показывается после загрузки истории и инвентаря */}
          {hasItemAwardsError ? (
            <p className="profile-progress__hint">
              Не удалось загрузить последние предметы.
            </p>
          ) : !areItemsLoaded || itemAwards === undefined ? (
            <p className="profile-progress__hint">Загружаем предметы…</p>
          ) : recentItems.length === 0 ? (
            <p className="profile-progress__hint">
              Пока нет полученных предметов.
            </p>
          ) : (
            <ul className="profile-recent__items">
              {recentItems.map((item) => (
                <li className="profile-recent__item" key={item.id}>
                  <div
                    className="profile-recent__card"
                    data-rarity={item.isNew ? undefined : item.rarity}
                    data-sealed={item.isNew ? "true" : undefined}
                  >
                    {item.isNew ? (
                      <span
                        className="profile-progress__avatar-placeholder"
                        aria-hidden="true"
                      >
                        ?
                      </span>
                    ) : (
                      <img src={item.image} alt="" />
                    )}
                  </div>
                  <span>{item.isNew ? "Не открыт" : item.name}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          className="profile-history"
          aria-labelledby="profile-history-title"
        >
          <h2 id="profile-history-title">История квестов</h2>

          {historyQuery.isError ? (
            <p className="profile-progress__hint">
              Не удалось загрузить историю квестов.
            </p>
          ) : historyQuery.isPending ? (
            <p className="profile-progress__hint">Загружаем историю…</p>
          ) : history.length === 0 ? (
            <p className="profile-progress__hint">
              Пока нет завершённых квестов.
            </p>
          ) : (
            <ul className="profile-history__list">
              {history.map(({ id, quest, xpChange, hpChange, goldChange }) => (
                <li
                  className="profile-history__row"
                  data-outcome={
                    quest.status === questStatuses.Failed
                      ? "failure"
                      : undefined
                  }
                  key={id.toString()}
                >
                  <a className="profile-history__name" href={`#quest/${id}`}>
                    {quest.description}
                  </a>
                  <span className="profile-history__category">
                    {questCategoryLabels[quest.category]}
                  </span>
                  <StatusBadge status={quest.status} />
                  <span className="profile-history__progress">
                    <span data-stat="xp">
                      {formatHistoryChange(xpChange, "XP")}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span data-stat="hp">
                      {formatHistoryChange(hpChange, "HP")}
                    </span>
                  </span>
                  <span className="profile-history__gold">
                    {formatHistoryChange(goldChange, "GOLD")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </section>
  );
}
