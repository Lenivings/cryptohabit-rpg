import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import Portal from "./Portal";
import type { ItemData } from "./itemMetadata";
import "../../styles/ui.css";
import { prefersReducedMotion } from "./useReducedMotion";

// InspectPortal - крупный просмотр предмета из карусели (04 Screens)
// Поверх страницы затемнение с размытием, по центру портал 430×625,
// под ним кнопка «Закрыть». Портал появляется из глубины (комната
// «углубляется»), наклоняется за курсором, слои двигаются с параллаксом.
// Esc, «Закрыть» или клик по фону закрывают; фокус возвращается на карту.
// reduced-motion: появление fade 150 мс, без наклона

type InspectPortalProps = {
  item: ItemData;
  // название квеста для строки «За квест: …»
  quest?: string;
  // карта в карусели, на неё вернётся фокус
  origin?: HTMLElement | null;
  onClose: () => void;
};

// наклон за курсором, градусов в каждую сторону
const TILT = 8;

const reduceMotion = prefersReducedMotion;

export default function InspectPortal({
  item,
  quest,
  origin = null,
  onClose,
}: InspectPortalProps) {
  const portalRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [closing, setClosing] = useState(false);
  const [returnTo] = useState(() => origin);

  // фокус сразу на «Закрыть» - единственная кнопка окна
  useLayoutEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);

  function requestClose() {
    if (closing) return;
    setClosing(true);
    // ждём, пока фон и портал погаснут (0,25 с), потом закрываем
    window.setTimeout(
      () => {
        onClose();
        returnTo?.focus({ preventScroll: true });
      },
      reduceMotion() ? 150 : 250,
    );
  }

  // Esc закрывает; ссылка на свежую функцию лежит в ref
  const close = useRef(requestClose);
  useEffect(() => {
    close.current = requestClose;
  });
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  // наклон по положению курсора на всём экране
  function tilt(event: ReactPointerEvent<HTMLDivElement>) {
    const portal = portalRef.current;
    // только мышью: на тач-экране и при reduced-motion наклона нет
    if (!portal || event.pointerType !== "mouse" || reduceMotion()) return;
    const x = event.clientX / window.innerWidth - 0.5;
    const y = event.clientY / window.innerHeight - 0.5;
    portal.style.setProperty("--tilt-x", `${-y * TILT * 2}deg`);
    portal.style.setProperty("--tilt-y", `${x * TILT * 2}deg`);
    portal.style.setProperty("--px", x.toFixed(3));
    portal.style.setProperty("--py", y.toFixed(3));
  }

  return (
    <div
      className="ui-inspect"
      data-closing={closing || undefined}
      role="dialog"
      aria-modal="true"
      aria-label={`Предмет: ${item.name}`}
      onPointerMove={tilt}
      onClick={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      {/* перспектива для наклона; клик мимо портала тоже закрывает */}
      <div
        className="ui-inspect__view"
        onClick={(event) => {
          if (event.target === event.currentTarget) requestClose();
        }}
      >
        <div ref={portalRef} className="ui-inspect__portal">
          <Portal item={item} size="lg" quest={quest} />
        </div>
      </div>

      <button
        ref={closeRef}
        type="button"
        className="ui-inspect__close"
        onClick={requestClose}
      >
        <span className="ui-inspect__close-face">Закрыть</span>
      </button>
    </div>
  );
}
