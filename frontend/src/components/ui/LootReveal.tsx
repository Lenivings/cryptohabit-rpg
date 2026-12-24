import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import AngledBanner from "./AngledBanner";
import Button from "./Button";
import CountUp from "./CountUp";
import Portal from "./Portal";
import type { ItemData } from "./itemMetadata";
import "../../styles/ui.css";
import { usePortalTilt } from "./usePortalTilt";
import { prefersReducedMotion } from "./useReducedMotion";

// LootReveal - анимация получения предмета поверх экрана
// Открывается по кнопке «Открыть предмет» в итоге выполненного квеста.
// Последовательность (~2,5 с, тайминги в ui.css, раздел LootReveal):
//   0,0 с  фон затемняется
//   0,3 с  плоский портал цвета редкости выезжает из глубины
//   0,9 с  задняя стена отъезжает, начинается 3D; стеклянные панели
//          разъезжаются вверх и вниз
//   1,3 с  предмет летит из глубины вперёд со вспышкой цвета редкости
//          (эпический: вспышка дольше и лёгкая тряска портала)
//   1,9 с  название и плашка редкости
//   2,2 с  под картой «+X XP, +Y HP» набегают (CountUp), «Новый уровень!»
// Клик по фону, Esc или «Пропустить» сразу показывают финальный кадр.
// Картинка предмета загружается до старта, чтобы ничего не мигало.
// При «уменьшить движение» сразу финальный кадр.

export type LootStats = {
  // изменения за квест (newXP - oldXP, newHP - oldHP)
  xp: number;
  hp: number;
  // уровень до и после; баннер «Новый уровень!», если вырос
  levelFrom?: number;
  levelTo?: number;
};

type LootRevealProps = {
  item: ItemData;
  stats?: LootStats;
  // название квеста для строки «За квест: …» в портале
  quest?: string;
  onClose: () => void;
  // кнопка «В инвентарь»; без неё показывается только «Закрыть»
  onOpenInventory?: () => void;
};

// когда показать числа и когда анимация закончилась (мс)
const STATS_AT = 2200;
const DONE_AT = { common: 2500, rare: 2500, epic: 2900 } as const;

function signed(value: number) {
  return value < 0 ? "-" : "+";
}

export default function LootReveal({
  item,
  stats,
  quest,
  onClose,
  onOpenInventory,
}: LootRevealProps) {
  // картинка загружена - можно начинать
  const [ready, setReady] = useState(false);
  // пропущено (или reduced-motion): всё сразу в финальном виде
  const [skipped, setSkipped] = useState(prefersReducedMotion);
  // таймеры от старта анимации
  const [statsShown, setStatsShown] = useState(false);
  const [done, setDone] = useState(false);
  const actionsRef = useRef<HTMLDivElement>(null);
  // портал покачивается и наклоняется за курсором, по стеклу ходит блик
  const portalRef = useRef<HTMLDivElement>(null);
  usePortalTilt(portalRef);

  // загрузка картинки до старта (decode ждёт, пока её можно нарисовать)
  useEffect(() => {
    let cancelled = false;
    const image = new Image();
    image.src = item.image;
    image
      .decode()
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [item.image]);

  // по таймеру показываются числа, потом кнопки финала
  useEffect(() => {
    if (!ready || skipped) return;
    const statsTimer = window.setTimeout(() => setStatsShown(true), STATS_AT);
    const doneTimer = window.setTimeout(
      () => setDone(true),
      DONE_AT[item.rarity],
    );
    return () => {
      window.clearTimeout(statsTimer);
      window.clearTimeout(doneTimer);
    };
  }, [ready, skipped, item.rarity]);

  const finished = done || skipped;
  const showStats = statsShown || skipped;

  // клик, Esc, «Пропустить» - сразу финальный кадр; Esc в финале - закрыть
  const keys = useRef({ finished, onClose });
  useEffect(() => {
    keys.current = { finished, onClose };
  }, [finished, onClose]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (keys.current.finished) keys.current.onClose();
      else setSkipped(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // фокус на первую кнопку: «Пропустить», а в финале «В инвентарь»
  useEffect(() => {
    actionsRef.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [finished, ready]);

  const levelUp =
    stats?.levelFrom !== undefined &&
    stats.levelTo !== undefined &&
    stats.levelTo > stats.levelFrom;

  return createPortal(
    <div
      className="ui-loot"
      role="dialog"
      aria-modal="true"
      aria-label={`Новый предмет: ${item.name}`}
      data-rarity={item.rarity}
      data-ready={ready || undefined}
      data-skip={skipped || undefined}
      style={
        { "--item-color": `var(--rarity-${item.rarity})` } as CSSProperties
      }
      // клик по фону во время анимации - пропустить
      onClick={(event) => {
        if (event.target === event.currentTarget && !finished) {
          setSkipped(true);
        }
      }}
    >
      <div className="ui-loot__stage">
        <div ref={portalRef} className="ui-loot__portal">
          <Portal item={item} size="lg" quest={quest} />
          {/* вспышка цвета редкости, когда предмет вылетает вперёд */}
          <span className="ui-loot__flash" aria-hidden="true" />
        </div>

        {/* итог квеста под картой: появляется после названия */}
        <div className="ui-loot__stats" aria-live="polite">
          {showStats && stats && (
            <>
              <span data-tone="xp">
                <CountUp
                  value={Math.abs(stats.xp)}
                  prefix={signed(stats.xp)}
                  suffix=" XP"
                  duration={skipped ? 1 : 600}
                />
              </span>
              <span data-tone="hp">
                <CountUp
                  value={Math.abs(stats.hp)}
                  prefix={signed(stats.hp)}
                  suffix=" HP"
                  duration={skipped ? 1 : 600}
                />
              </span>
            </>
          )}
          {showStats && levelUp && (
            <AngledBanner tone="gold" size="sm" className="ui-loot__level">
              Новый уровень! {stats?.levelTo}
            </AngledBanner>
          )}
        </div>
      </div>

      <div className="ui-loot__actions" ref={actionsRef}>
        {finished ? (
          <>
            {onOpenInventory && (
              <Button variant="primary" onClick={onOpenInventory}>
                В инвентарь
              </Button>
            )}
            <Button variant="secondary" onClick={onClose}>
              Закрыть
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={() => setSkipped(true)}>
            Пропустить
          </Button>
        )}
      </div>
    </div>,
    document.body,
  );
}
