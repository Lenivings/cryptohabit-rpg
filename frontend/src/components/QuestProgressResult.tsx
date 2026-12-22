import { formatUnits } from "viem";
import type { useQuestProgressResult } from "../hooks/useQuestProgressResult";
import { useProgressLimits } from "../hooks/useStats";
import { AngledBanner, CountUp } from "./ui";
import type { ReactNode } from "react";

type QuestProgressResultProps = {
  result: ReturnType<typeof useQuestProgressResult>["data"];
  isFailed: boolean;
  goldAmount: bigint | undefined;
  loot?: ReactNode;
};

// знак добавляется перед ненулевым изменением, ноль выводится без знака
function formatProgressChange(change: bigint | undefined, unit: "XP" | "HP") {
  if (change === undefined) return "—";

  const magnitude = change < 0n ? -change : change;
  const sign = change > 0n ? "+" : change < 0n ? "−" : "";

  return `${sign}${magnitude} ${unit}`;
}

export default function QuestProgressResult({
  result,
  isFailed,
  goldAmount,
  loot,
}: QuestProgressResultProps) {
  const { xpPerLevel } = useProgressLimits();
  const stats = result?.stats;

  // опыт и здоровье берутся из события именно этого квеста
  const xpChange = stats ? stats.newXP - stats.oldXP : undefined;
  const hpChange = stats ? stats.newHP - stats.oldHP : undefined;
  const hasLevelChange = stats && stats.newLevel !== stats.oldLevel;
  const isLevelUp = stats && stats.newLevel > stats.oldLevel;

  // целые суммы анимируются, дробные показываются с точностью контракта
  const goldValue =
    goldAmount === undefined ? undefined : formatUnits(goldAmount, 18);
  const goldSign = goldAmount === 0n ? "" : isFailed ? "−" : "+";
  const canAnimateGold =
    goldValue !== undefined &&
    !goldValue.includes(".") &&
    Number.isSafeInteger(Number(goldValue));

  return (
    <section
      className="quest-details__outcome-summary"
      data-outcome={isFailed ? "failure" : "success"}
      aria-labelledby="quest-result-title"
    >
      <h2 id="quest-result-title">
        <AngledBanner tone={isFailed ? "danger" : "magenta"}>
          {isFailed ? "Квест провален" : "Квест выполнен!"}
        </AngledBanner>
      </h2>

      <div className="quest-details__outcome-row">
        <dl>
          <div>
            <dt>{isFailed ? "В казну гильдии" : "Вернулось"}</dt>
            <dd data-tone={isFailed ? "danger" : "gold"}>
              {goldValue === undefined ? (
                "—"
              ) : canAnimateGold ? (
                <CountUp
                  value={Number(goldValue)}
                  prefix={goldSign}
                  suffix=" GOLD"
                />
              ) : (
                `${goldSign}${goldValue.replace(".", ",")} GOLD`
              )}
            </dd>
          </div>

          <div>
            <dt>Опыт</dt>
            <dd data-tone={isFailed ? "danger" : "xp"}>
              {formatProgressChange(xpChange, "XP")}
            </dd>
          </div>

          <div>
            <dt>Здоровье</dt>
            <dd data-tone={isFailed ? "danger" : "hp"}>
              {formatProgressChange(hpChange, "HP")}
            </dd>
          </div>
        </dl>

        {loot}

        {isFailed && (
          <a className="quest-details__new-quest" href="#quest/new">
            Новый квест
          </a>
        )}
      </div>

      {/* уровень сравнивается до и после закрытия, как и значения XP и HP */}
      {stats && hasLevelChange && (
        <p
          className="quest-details__result-level"
          data-direction={isLevelUp ? "up" : "down"}
        >
          {isLevelUp && (
            <AngledBanner tone="gold" size="sm">
              Новый уровень!
            </AngledBanner>
          )}

          <strong>
            {isLevelUp ? "Ур." : "Уровень"} {stats.oldLevel.toString()} →{" "}
            {stats.newLevel.toString()}
          </strong>

          {/* остаток опыта считается внутри старого и нового уровней */}
          {xpPerLevel !== undefined && xpPerLevel > 0n && (
            <span className="quest-details__result-level-xp">
              {isLevelUp
                ? `Теперь ${stats.newXP % xpPerLevel} / ${xpPerLevel} XP`
                : `Было ${stats.oldXP % xpPerLevel} / ${xpPerLevel}, стало ${
                    stats.newXP % xpPerLevel
                  } / ${xpPerLevel} XP`}
            </span>
          )}
        </p>
      )}
    </section>
  );
}
