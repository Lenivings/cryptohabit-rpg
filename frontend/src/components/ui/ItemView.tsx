import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { rarityLabels, type ItemData } from "./itemMetadata";
import "../../styles/ui.css";

// ItemView - крупный просмотр предмета поверх страницы (модальное окно)
// Слева портал (комната по редкости + картинка предмета), справа
// название, описание, полоски характеристик и блок «У тебя / Впервые
// получен / Токен». Цвет рамок и свечения берётся из редкости.
// Анимации:
// - окно вырастает из карты origin и при закрытии уменьшается обратно
//   в неё (FLIP: getBoundingClientRect + transform), фон затемняется
//   и размывается;
// - портал наклоняется за курсором;
// - полоски характеристик заполняются от 0 по очереди (сдвиг 80 мс);
// - стрелки листают предметы без закрытия, содержимое плавно сменяется.
// Esc и ✕ закрывают, клик по фону тоже; ← → листают. После закрытия фокус возвращается на карту.
// reduced-motion: окно появляется fade 150 мс, полоски сразу полные

type ItemViewProps = {
  item: ItemData;
  // сколько таких токенов у игрока
  count?: number;
  // строка «Впервые получен», например: 16.12 · «Месяц утренней рутины»
  firstReceived?: string;
  // карта, по которой кликнули: из неё окно вырастает и в неё уходит
  origin?: HTMLElement | null;
  onClose: () => void;
  // без onPrev / onNext стрелка неактивна
  onPrev?: () => void;
  onNext?: () => void;
  className?: string;
};

// сколько очков занимает полную полоску
const STAT_MAX = 44;
// наклон портала за курсором, градусов в каждую сторону
const TILT = 8;

const reduceMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// transform, который ставит карточку окна поверх карты origin (её размер
// и место) - с него начинается рост окна и им заканчивается закрытие
function flipFrom(card: HTMLElement, origin: HTMLElement | null) {
  if (!origin?.isConnected) return null;
  const from = origin.getBoundingClientRect();
  const to = card.getBoundingClientRect();
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${from.width / to.width}, ${from.height / to.height})`;
}

export default function ItemView({
  item,
  count = 1,
  firstReceived,
  origin = null,
  onClose,
  onPrev,
  onNext,
  className,
}: ItemViewProps) {
  const titleId = useId();
  const cardRef = useRef<HTMLElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  // карта и фокус на момент открытия: сюда вернёмся при закрытии
  const [openedFrom] = useState(() => ({
    origin,
    focus: document.activeElement as HTMLElement | null,
  }));
  const [closing, setClosing] = useState(false);

  // рост окна из карты: до первой отрисовки ставим карточку на место
  // карты и анимируем её в обычное положение
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const from = reduceMotion() ? null : flipFrom(card, openedFrom.origin);
    if (from) {
      card.animate(
        [
          { transform: from, opacity: 0.4 },
          { transform: "none", opacity: 1 },
        ],
        { duration: 380, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      );
    } else {
      card.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150 });
    }
    // фокус внутрь окна, на крестик
    closeRef.current?.focus({ preventScroll: true });
  }, [openedFrom]);

  // закрытие: окно уменьшается обратно в карту, потом onClose
  function requestClose() {
    const card = cardRef.current;
    if (closing || !card) return;
    setClosing(true);
    const to = reduceMotion() ? null : flipFrom(card, openedFrom.origin);
    const animation = to
      ? card.animate(
          [
            { transform: "none", opacity: 1 },
            { transform: to, opacity: 0 },
          ],
          {
            duration: 300,
            easing: "cubic-bezier(0.4, 0, 1, 1)",
            fill: "forwards",
          },
        )
      : card.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 150,
          fill: "forwards",
        });
    animation.onfinish = () => {
      onClose();
      // фокус обратно на карту (или туда, где был до открытия)
      (openedFrom.origin ?? openedFrom.focus)?.focus({ preventScroll: true });
    };
  }

  // Esc и стрелки слушаем на всём окне браузера; в ref лежат свежие
  // функции, чтобы не переподписываться на каждой перерисовке
  const keys = useRef({ close: requestClose, prev: onPrev, next: onNext });
  useEffect(() => {
    keys.current = { close: requestClose, prev: onPrev, next: onNext };
  });
  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") keys.current.close();
      if (event.key === "ArrowLeft") keys.current.prev?.();
      if (event.key === "ArrowRight") keys.current.next?.();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  // Tab ходит по кругу только внутри окна
  function trapFocus(event: ReactKeyboardEvent) {
    if (event.key !== "Tab" || !dialogRef.current) return;
    const buttons = [
      ...dialogRef.current.querySelectorAll<HTMLButtonElement>(
        "button:not(:disabled)",
      ),
    ];
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  // наклон портала: курсор слева - портал повёрнут влево, сверху - назад
  function tilt(event: ReactPointerEvent<HTMLDivElement>) {
    const slot = slotRef.current;
    if (!slot || reduceMotion()) return;
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - 0.5;
    const y = (event.clientY - box.top) / box.height - 0.5;
    slot.style.setProperty("--tilt-x", `${-y * TILT * 2}deg`);
    slot.style.setProperty("--tilt-y", `${x * TILT * 2}deg`);
  }

  function resetTilt() {
    slotRef.current?.style.removeProperty("--tilt-x");
    slotRef.current?.style.removeProperty("--tilt-y");
  }

  // строка на нижней панели портала: «Дисциплина +10 · Сила воли +5»
  const statsLine = item.stats
    .map((stat) => `${stat.label} +${stat.value}`)
    .join(" · ");

  return (
    // фон: затемнение + размытие; клик по самому фону закрывает окно
    <div
      className="ui-item-view-backdrop"
      data-closing={closing || undefined}
      onClick={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <div
        ref={dialogRef}
        className={["ui-item-view", className].filter(Boolean).join(" ")}
        data-rarity={item.rarity}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={trapFocus}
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

        <article ref={cardRef} className="ui-item-view__card">
          {/* key = id: при листании содержимое создаётся заново и плавно
              проявляется, а сама карточка остаётся на месте */}
          <div key={item.id} className="ui-item-view__content">
            <div
              className="ui-item-view__portal"
              onPointerMove={tilt}
              onPointerLeave={resetTilt}
            >
              <div ref={slotRef} className="ui-item-view__slot">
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
                <div className="ui-item-view__tag">
                  {rarityLabels[item.rarity]}
                </div>
              </div>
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
                {item.stats.map((stat, index) => (
                  <li key={stat.label} className="ui-item-view__stat">
                    <span className="ui-item-view__stat-label">
                      {stat.label}
                    </span>
                    <span className="ui-item-view__track">
                      {/* --fill - длина полоски, --i - её номер для задержки */}
                      <span
                        className="ui-item-view__fill"
                        style={
                          {
                            "--fill": `${Math.min(stat.value / STAT_MAX, 1) * 100}%`,
                            "--i": index,
                          } as CSSProperties
                        }
                      />
                    </span>
                    <span className="ui-item-view__stat-value">
                      +{stat.value}
                    </span>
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
          </div>

          <button
            ref={closeRef}
            type="button"
            className="ui-item-view__close"
            aria-label="Закрыть"
            onClick={requestClose}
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
    </div>
  );
}
