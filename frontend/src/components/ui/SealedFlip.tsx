import { useEffect, useRef, useState, type CSSProperties } from "react";
import { rarityLabels, type ItemData } from "./itemMetadata";
import "../../styles/ui.css";

// SealedFlip - закрытая карта «?»
// Лицо: окно с полом-сеткой и голубым «?». Кадры Edge и EdgeBack из Figma -
// это середина поворота, их рисует сама анимация.
//
// Два режима:
// 1. Предмет не получен (item нет): по клику карта переворачивается и
//    показывает оборот с подсказкой, повторный клик возвращает лицо.
// 2. Новый предмет (item + isNew): на обороте сам предмет - иконка в рамке
//    цвета редкости, название и редкость. Карта переворачивается сама,
//    когда её видно (как открытие кейса), со вспышкой цвета редкости.
//    Через 1,2 с после переворота вызывается onRevealed(id) - предмет
//    отмечается увиденным. Перевернуть можно и кликом или Enter
//
// Когда «видно»: по умолчанию - IntersectionObserver (карта на экране
// хотя бы на 60%). Кольцо инвентаря передаёт reveal само: в 3D-кольце
// задние карты тоже «на экране», поэтому кольцо говорит, какая карта
// повернулась к игроку лицом.

type SealedFlipProps = {
  // подпись под окном на лицевой стороне
  label?: string;
  // текст на обороте (режим 1)
  hint?: string;
  // открыть сразу оборотом (для превью)
  defaultFlipped?: boolean;
  // новый предмет для режима 2
  item?: ItemData;
  isNew?: boolean;
  // кольцо говорит: карта повёрнута к игроку - пора переворачивать;
  // не передан - карта решает сама через IntersectionObserver
  reveal?: boolean;
  // предмет показан - отметить увиденным
  onRevealed?: (id: number) => void;
  className?: string;
};

// сколько оборот с предметом стоит перед игроком до onRevealed
const REVEAL_HOLD_MS = 1200;

export default function SealedFlip({
  label = "Закрытый дроп",
  hint = "Неизвестный предмет. Выполняй квесты, чтобы найти.",
  defaultFlipped = false,
  item,
  isNew = false,
  reveal,
  onRevealed,
  className,
}: SealedFlipProps) {
  // перевёрнута ли карта; data-flipped включает поворот в ui.css
  const [flipped, setFlipped] = useState(defaultFlipped);
  // карту ещё никто не видел - включает вспышку при перевороте
  const isNewItem = Boolean(item && isNew);
  const [seenOnScreen, setSeenOnScreen] = useState(false);
  const cardRef = useRef<HTMLButtonElement>(null);

  // режим 2 без reveal снаружи: ждём, пока карта появится на экране
  useEffect(() => {
    const card = cardRef.current;
    if (!isNewItem || reveal !== undefined || !card) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setSeenOnScreen(true);
          observer.disconnect();
        }
      },
      { threshold: 0.6 },
    );
    observer.observe(card);

    return () => observer.disconnect();
  }, [isNewItem, reveal]);

  // карта видна (или кольцо повернуло её к игроку) - переворот
  // с небольшой паузой, чтобы игрок успел заметить закрытую карту
  const shouldReveal = isNewItem && (reveal ?? seenOnScreen);
  useEffect(() => {
    if (!shouldReveal) return;
    const timer = window.setTimeout(() => setFlipped(true), 250);
    return () => window.clearTimeout(timer);
  }, [shouldReveal]);

  // новый предмет показан - через REVEAL_HOLD_MS отмечаем увиденным
  const revealedId = isNewItem && flipped ? item?.id : undefined;
  const onRevealedRef = useRef(onRevealed);
  useEffect(() => {
    onRevealedRef.current = onRevealed;
  }, [onRevealed]);
  useEffect(() => {
    if (revealedId === undefined) return;
    const timer = window.setTimeout(
      () => onRevealedRef.current?.(revealedId),
      REVEAL_HOLD_MS,
    );
    return () => window.clearTimeout(timer);
  }, [revealedId]);

  // подпись для диктора: открытая карта с предметом называет предмет
  let ariaLabel = `${label}: перевернуть карту`;
  if (flipped) {
    ariaLabel = item ? `${item.name}, ${rarityLabels[item.rarity]}` : hint;
  } else if (isNewItem) {
    ariaLabel = "Новый предмет: перевернуть карту";
  }

  return (
    <button
      ref={cardRef}
      type="button"
      className={["ui-sealed", className].filter(Boolean).join(" ")}
      data-flipped={flipped || undefined}
      // data-new включает вспышку цвета редкости при перевороте
      data-new={isNewItem || undefined}
      data-rarity={item?.rarity}
      style={
        item
          ? ({
              "--item-color": `var(--rarity-${item.rarity})`,
            } as CSSProperties)
          : undefined
      }
      // aria-pressed говорит диктору, что кнопка-переключатель нажата
      aria-pressed={flipped}
      aria-label={ariaLabel}
      // новый предмет переворачивается один раз и обратно не закрывается
      onClick={() => setFlipped((value) => (isNewItem ? true : !value))}
    >
      {/* inner крутится целиком, обе стороны лежат в нём друг на друге */}
      <span className="ui-sealed__inner" aria-hidden="true">
        <span className="ui-sealed__face ui-sealed__face--front">
          <span className="ui-sealed__window">
            {/* пол-сетка в перспективе и тёмный градиент сверху */}
            <span className="ui-sealed__floor" />
            <span className="ui-sealed__shade" />
            <span className="ui-sealed__mark">?</span>
          </span>
          <span className="ui-sealed__label">
            {isNewItem ? "Новый предмет" : label}
          </span>
        </span>

        {item ? (
          // оборот с предметом: иконка в рамке редкости, название, редкость
          <span className="ui-sealed__face ui-sealed__face--back ui-sealed__face--item">
            <img className="ui-sealed__art" src={item.image} alt="" />
            <span className="ui-sealed__name">{item.name}</span>
            <span className="ui-sealed__rarity">
              {rarityLabels[item.rarity]}
            </span>
          </span>
        ) : (
          <span className="ui-sealed__face ui-sealed__face--back">
            <span className="ui-sealed__mark-small">?</span>
            <span className="ui-sealed__hint">{hint}</span>
          </span>
        )}
      </span>
    </button>
  );
}
