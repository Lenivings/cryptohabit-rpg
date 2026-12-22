import { useState, type CSSProperties } from "react";
import { useAwardedItem } from "../hooks/useAwardedItem";
import { AngledBanner, Button, LootReveal, type LootStats } from "./ui";
import "../styles/quest-loot.css";

// QuestLoot - «Новый предмет» в итоге выполненного квеста: 
// иконка в рамке редкости, баннер и кнопка Открыть предмет». 
// Кнопка запускает LootReveal поверх экрана.
// Показывается только автору квеста, когда событие ItemAwarded уже есть

type QuestLootProps = {
  questId: bigint;
  // название квеста для строки «За квест: …»
  quest?: string;
  // изменения XP/HP и уровня из StatsChanged, если они известны
  stats?: LootStats;
  // кнопка «В инвентарь» в конце анимации
  onOpenInventory?: () => void;
};

export default function QuestLoot({
  questId,
  quest,
  stats,
  onOpenInventory,
}: QuestLootProps) {
  const { item, isMine } = useAwardedItem(questId);
  const [open, setOpen] = useState(false);

  if (!item || !isMine) return null;

  return (
    <div
      className="quest-loot"
      style={
        { "--item-color": `var(--rarity-${item.rarity})` } as CSSProperties
      }
    >
      <img className="quest-loot__thumb" src={item.image} alt="" />

      <div className="quest-loot__side">
        <AngledBanner size="sm">Новый предмет</AngledBanner>
        <Button variant="primary" onClick={() => setOpen(true)}>
          Открыть предмет
        </Button>
      </div>

      {open && (
        <LootReveal
          item={item}
          quest={quest}
          stats={stats}
          onClose={() => setOpen(false)}
          onOpenInventory={onOpenInventory}
        />
      )}
    </div>
  );
}