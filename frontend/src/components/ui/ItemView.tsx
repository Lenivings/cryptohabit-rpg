import { useEffect, useId, type CSSProperties } from "react";
import { rarityLabels, type ItemData } from "./itemMetadata";
import "../../styles/ui.css";

// ItemView - крупный просмотр предмета из инвентаря
// Слева портал (комната по редкости + картинка предмета), справа
// название, описание, полоски характеристик и блок «У тебя / Впервые
// получен / Токен». Цвет рамок и свечения берётся из редкости.
// Анимация: карточка появляется с увеличением, предмет в портале парит.
// Клавиши: Esc закрывает, стрелки ← → листают

type ItemViewProps = {
  item: ItemData;
  // сколько таких токенов у игрока
  count?: number;
  // строка «Впервые получен»
  firstReceived?: string;
  onClose: () => void;
  // без onPrev / onNext стрелка неактивна
  onPrev?: () => void;
  onNext?: () => void;
  className?: string;
};

// сколько очков занимает полную полоску
const STAT_MAX = 44;

export default function ItemView({
  item,
  count = 1,
  firstReceived,
  onClose,
  onPrev,
  onNext,
  className,
}: ItemViewProps) {
  const titleId = useId();

  // Esc и стрелки работают, пока окно открыто
  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft") onPrev?.();
      if (event.key === "ArrowRight") onNext?.();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose, onPrev, onNext]);

  // строка на нижней панели портала: «Дисциплина +10 · Сила воли +5»
  const statsLine = item.stats
    .map((stat) => `${stat.label} +${stat.value}`)
    .join(" · ");

  return (
    <div
      className={["ui-item-view", className].filter(Boolean).join(" ")}
      data-rarity={item.rarity}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <button
        type="button"
        className="ui-item-view__nav"
        aria-label="Предыдущий предмет"
        disabled={!onPrev}
        onClick={onPrev}
      >
        <span className="ui-item-view__nav-face">{"<"}</span>
      </button>

      {/* key = id: при листании карточка создаётся заново и анимация
          появления проигрывается снова */}
      <article key={item.id} className="ui-item-view__card">
        <div className="ui-item-view__slot">
          {/* окно портала: фон - комната room-{редкость}-mini.png */}
          <div
            className="ui-item-view__window"
            style={{
              backgroundImage: `url("/assets/portal/room-${item.rarity}-mini.png")`,
            }}
          >
            <img className="ui-item-view__art" src={item.image} alt="" />
          </div>
          <div className="ui-item-view__panel ui-item-view__panel--name">
            {item.name}
          </div>
          <div className="ui-item-view__panel ui-item-view__panel--info">
            {statsLine}
          </div>
          <div className="ui-item-view__tag">{rarityLabels[item.rarity]}</div>
        </div>

        <div className="ui-item-view__details">
          <div className="ui-item-view__tags">
            <span className="ui-badge ui-item-view__rarity">
              {rarityLabels[item.rarity]}
            </span>
            <span className="ui-item-view__sphere">{item.sphere}</span>
          </div>

          <h2 id={titleId} className="ui-item-view__title">
            {item.name}
          </h2>
          <p className="ui-item-view__description">{item.description}</p>

          <h3 className="ui-item-view__subtitle">Характеристики</h3>
          <ul className="ui-item-view__stats">
            {item.stats.map((stat) => (
              <li key={stat.label} className="ui-item-view__stat">
                <span className="ui-item-view__stat-label">{stat.label}</span>
                {/* ширина заливки передаётся через переменную --fill */}
                <span
                  className="ui-item-view__track"
                  style={
                    {
                      "--fill": `${Math.min(stat.value / STAT_MAX, 1) * 100}%`,
                    } as CSSProperties
                  }
                />
                <span className="ui-item-view__stat-value">+{stat.value}</span>
              </li>
            ))}
          </ul>

          <dl className="ui-item-view__facts">
            <div>
              <dt>У тебя</dt>
              <dd>×{count}</dd>
            </div>
            {firstReceived && (
              <div>
                <dt>Впервые получен</dt>
                <dd>{firstReceived}</dd>
              </div>
            )}
            <div>
              <dt>Токен</dt>
              <dd>ERC-1155 · id {item.id}</dd>
            </div>
          </dl>
        </div>

        <button
          type="button"
          className="ui-item-view__close"
          aria-label="Закрыть"
          onClick={onClose}
        >
          ✕
        </button>
      </article>

      <button
        type="button"
        className="ui-item-view__nav"
        data-direction="next"
        aria-label="Следующий предмет"
        disabled={!onNext}
        onClick={onNext}
      >
        <span className="ui-item-view__nav-face">{"<"}</span>
      </button>
    </div>
  );
}
