import { useState } from "react";
import "../../styles/ui.css";

// SealedFlip - закрытая карта «?» для предмета, который ещё не выпадал
// Лицо: окно с полом-сеткой и голубым «?». По клику карта
// переворачивается и показывает оборот с подсказкой,
// повторный клик возвращает лицо. Кадры Edge и EdgeBack из Figma -
// это середина поворота, их рисует сама анимация

type SealedFlipProps = {
  // подпись под окном на лицевой стороне
  label?: string;
  // текст на обороте
  hint?: string;
  // открыть сразу оборотом (для превью)
  defaultFlipped?: boolean;
  className?: string;
};

export default function SealedFlip({
  label = "Закрытый дроп",
  hint = "Неизвестный предмет. Выполняй квесты, чтобы найти.",
  defaultFlipped = false,
  className,
}: SealedFlipProps) {
  // перевёрнута ли карта; data-flipped включает поворот в ui.css
  const [flipped, setFlipped] = useState(defaultFlipped);

  return (
    <button
      type="button"
      className={["ui-sealed", className].filter(Boolean).join(" ")}
      data-flipped={flipped || undefined}
      // aria-pressed говорит диктору, что кнопка-переключатель нажата
      aria-pressed={flipped}
      aria-label={flipped ? hint : `${label}: перевернуть карту`}
      onClick={() => setFlipped((value) => !value)}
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
          <span className="ui-sealed__label">{label}</span>
        </span>

        <span className="ui-sealed__face ui-sealed__face--back">
          <span className="ui-sealed__mark-small">?</span>
          <span className="ui-sealed__hint">{hint}</span>
        </span>
      </span>
    </button>
  );
}