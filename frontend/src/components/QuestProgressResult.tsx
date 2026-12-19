import type { useQuestProgressResult } from "../hooks/useQuestProgressResult";

type QuestProgressResultProps = {
  result: NonNullable<ReturnType<typeof useQuestProgressResult>["data"]>;
};

// знак изменения добавляется только к ненулевому значению
function formatChange(change: bigint) {
  if (change > 0n) return `+${change}`;
  if (change < 0n) return `−${-change}`;

  return "0";
}

export default function QuestProgressResult({
  result,
}: QuestProgressResultProps) {
  const { successful, stats } = result;

  // изменения считаются по значениям до и после закрытия из StatsChanged
  const xpChange = stats.newXP - stats.oldXP;
  const hpChange = stats.newHP - stats.oldHP;

  return (
    <section
      className="quest-details__result"
      data-outcome={successful ? "success" : "failure"}
      aria-labelledby="quest-result-title"
    >
      <h2 id="quest-result-title">
        {successful ? "Квест выполнен!" : "Квест провален"}
      </h2>

      <dl className="quest-details__result-stats">
        <div>
          <dt>Опыт</dt>
          <dd>{formatChange(xpChange)} XP</dd>
        </div>

        <div>
          <dt>Здоровье</dt>
          <dd>{formatChange(hpChange)} HP</dd>
        </div>
      </dl>

      {stats.newLevel !== stats.oldLevel && (
        <p className="quest-details__result-level">
          {stats.newLevel > stats.oldLevel && <strong>Новый уровень! </strong>}
          Уровень {stats.oldLevel.toString()} → {stats.newLevel.toString()}
        </p>
      )}
    </section>
  );
}
