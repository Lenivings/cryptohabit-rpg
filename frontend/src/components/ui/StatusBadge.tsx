import { questStatuses, type QuestStatus } from "../../types/quest";
import "../../styles/ui.css";

// StatusBadge - плашка статуса квеста в правом верхнем углу карточки.
// Достаточно передать статус из контракта, подпись и цвет компонент выберет сам

// подпись и цвет плашки по статусу квеста из IQuestManager
const badgeByStatus: Record<QuestStatus, { label: string; tone: string }> = {
  [questStatuses.Active]: { label: "Активен", tone: "active" },
  [questStatuses.ProofSubmitted]: { label: "Голосование", tone: "voting" },
  [questStatuses.Completed]: { label: "Выполнен", tone: "completed" },
  [questStatuses.Failed]: { label: "Провален", tone: "failed" },
  // Expired = судьи не набрали большинства, ставка вернулась
  [questStatuses.Expired]: { label: "Ничья", tone: "draw" },
};

type StatusBadgeProps = {
  status: QuestStatus;
  className?: string;
};

export default function StatusBadge({ status, className }: StatusBadgeProps) {
  // tone попадает в data-tone, по нему ui.css красит рамку и текст
  const { label, tone } = badgeByStatus[status];

  return (
    <span
      className={["ui-badge", className].filter(Boolean).join(" ")}
      data-tone={tone}
    >
      {label}
    </span>
  );
}