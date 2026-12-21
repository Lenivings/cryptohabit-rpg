import { useState, type CSSProperties } from "react";
import SealedFlip from "./SealedFlip";
import type { ItemData } from "./itemMetadata";
import "../../styles/ui.css";

// InventoryRing - двойное 3D-кольцо коллекции: два кольца по 10 карт
// Кольца медленно крутятся навстречу друг другу; наведение мышки
// или фокус останавливают кольцо, стрелки <- -> поворачивают на одну карту.
// Закрытый предмет - SealedFlip (клик переворачивает карту),
// открытый - мини-портал с картинкой, клик открывает ItemView

export type InventorySlot = {
  // номер токена ERC-1155 (1–20)
  id: number;
  // данные есть только у открытых предметов
  item?: ItemData;
};

type InventoryRingProps = {
  slots: InventorySlot[];
  onOpen: (item: ItemData) => void;
  // сколько карт в одном кольце
  perRing?: number;
  className?: string;
};

export default function InventoryRing({
  slots,
  onOpen,
  perRing = 10,
  className,
}: InventoryRingProps) {
  // режем 20 ячеек на кольца по perRing: 1–10 сверху, 11–20 снизу
  const rings: InventorySlot[][] = [];
  for (let start = 0; start < slots.length; start += perRing) {
    rings.push(slots.slice(start, start + perRing));
  }

  return (
    <div className={["ui-rings", className].filter(Boolean).join(" ")}>
      {rings.map((ringSlots, index) => (
        <Ring
          key={index}
          slots={ringSlots}
          onOpen={onOpen}
          // нижнее кольцо крутится в обратную сторону
          reverse={index % 2 === 1}
          label={`Кольцо ${index + 1}: предметы ${ringSlots[0].id}–${ringSlots[ringSlots.length - 1].id}`}
        />
      ))}
    </div>
  );
}

type RingProps = {
  slots: InventorySlot[];
  onOpen: (item: ItemData) => void;
  reverse: boolean;
  label: string;
};

function Ring({ slots, onOpen, reverse, label }: RingProps) {
  // на сколько карт кольцо повёрнуто стрелками
  const [step, setStep] = useState(0);
  // угол между соседними картами: 360 / 10 = 36
  const angle = 360 / slots.length;

  return (
    <section
      className="ui-ring"
      data-direction={reverse ? "reverse" : undefined}
      aria-label={label}
      // --ring-turn поворачивает кольцо стрелками
      style={{ "--ring-turn": `${-step * angle}deg` } as CSSProperties}
    >
      <button
        type="button"
        className="ui-ring__nav"
        aria-label="Повернуть кольцо назад"
        onClick={() => setStep(step - 1)}
      >
        ←
      </button>

      <div className="ui-ring__stage">
        {/* track - поворот стрелками, spin - медленное вращение */}
        <div className="ui-ring__track">
          <ul className="ui-ring__spin">
            {slots.map((slot, index) => (
              <li
                key={slot.id}
                className="ui-ring__slot"
                // каждая карта стоит на своём угле и отодвинута от центра
                style={
                  { "--slot-angle": `${index * angle}deg` } as CSSProperties
                }
              >
                {slot.item ? (
                  <OpenedCard item={slot.item} onOpen={onOpen} />
                ) : (
                  <SealedFlip />
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <button
        type="button"
        className="ui-ring__nav"
        aria-label="Повернуть кольцо вперёд"
        onClick={() => setStep(step + 1)}
      >
        →
      </button>
    </section>
  );
}

// открытый предмет: мини-портал цвета редкости с картинкой и названием
function OpenedCard({
  item,
  onOpen,
}: {
  item: ItemData;
  onOpen: (item: ItemData) => void;
}) {
  return (
    <button
      type="button"
      className="ui-ring__item"
      data-rarity={item.rarity}
      aria-label={`${item.name}: открыть просмотр`}
      onClick={() => onOpen(item)}
    >
      <span
        className="ui-ring__item-window"
        style={{
          backgroundImage: `url("/assets/portal/room-${item.rarity}-mini.png")`,
        }}
      >
        <img className="ui-ring__item-art" src={item.image} alt="" />
      </span>
      <span className="ui-ring__item-name">{item.name}</span>
    </button>
  );
}
