import type { ReactNode } from "react";
import { formatUnits } from "viem";
import {
  questCategoryLabels,
  questStatuses,
  type Quest,
  type QuestStatus,
} from "../types/quest";

// подписи состояний из IQuestManager
const statusLabels: Record<QuestStatus, string> = {
  [questStatuses.Active]: "Активен",
  [questStatuses.ProofSubmitted]: "На голосовании",
  [questStatuses.Completed]: "Выполнен",
  [questStatuses.Failed]: "Провален",
};

type QuestCardProps = {
  quest: Quest;
  children?: ReactNode;
};

export default function QuestCard({ quest, children }: QuestCardProps) {
  // дедлайн в контракте хранится в секундах
  const proofDeadline = new Date(Number(quest.deadline) * 1000).toLocaleString(
    "ru-RU",
  );

  return (
    <article>
      <h2>{quest.description}</h2>

      {/* номер сферы отображается как название из types/quest */}
      <p>Сфера: {questCategoryLabels[quest.category]}</p>

      <p>Статус: {statusLabels[quest.status]}</p>
      <p>Ставка: {formatUnits(quest.stake, 18)} GOLD</p>
      <p>Срок подачи доказательства: {proofDeadline}</p>
      <p>
        Голоса: {quest.votesFor.toString()} за, {quest.votesAgainst.toString()}{" "}
        против
      </p>
      {children}
    </article>
  );
}
