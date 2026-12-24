import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import InspectPortal from "./InspectPortal";
import Portal from "./Portal";
import SealedFlip from "./SealedFlip";
import type { ItemData } from "./itemMetadata";
import "../../styles/ui.css";
import { prefersReducedMotion } from "./useReducedMotion";

// InventoryRing - двухэтажный 3D-цилиндр коллекции: два кольца по 10 карт
// Видно верхнее кольцо целиком и краешек нижнего; кнопка ↓ опускает
// взгляд на нижнее кольцо, ↑ возвращает наверх. Стрелки ← → крутят
// кольцо, на которое сейчас смотрим.
// Сами кольца непрерывно и плавно крутятся навстречу друг другу (оборот за 60 с), а когда мышка над
// цилиндром - мягко тормозят и стоят. Задняя сторона кольца видна насквозь:
// у закрытых карт там оборот «Неизвестный предмет».
// Закрытый предмет - SealedFlip (клик переворачивает),
// новый (item.isNew) - тоже SealedFlip, но с предметом на обороте: кольцо
// само поворачивает его к игроку, останавливается, и карта переворачивается;
// после onRevealed предмет становится обычным открытым;
// открытый - Portal Mini;
// клик открывает поверх карусели крупный портал InspectPortal
// ItemView в карусели не используется - он открывается из квадратиков коллекции под ней.

export type InventorySlot = {
  // номер токена ERC-1155 (1–20)
  id: number;
  // данные есть только у открытых предметов
  item?: ItemData;
};

type InventoryRingProps = {
  slots: InventorySlot[];
  // остановить вращение (#, пока открыт ItemView коллекции)
  paused?: boolean;
  // сколько карт в одном кольце
  perRing?: number;
  // новая карта перевернулась - отметить предмет увиденным
  onRevealed?: (id: number) => void;
  className?: string;
};

// радиус кольца считается по числу карт: соседние карты стоят на
// расстоянии CARD_SPACING по кругу (портал 220px + просвет), поэтому
// кольцо из 10, 6 или 4 карт остаётся кольцом; не меньше MIN_RADIUS.
// 10 карт → ~390px. Значение уходит в ui.css как --ring-radius
const CARD_SPACING = 240;
const MIN_RADIUS = 300;

function ringRadius(cards: number) {
  if (cards < 3) return MIN_RADIUS;
  return Math.max(
    MIN_RADIUS,
    Math.round(CARD_SPACING / (2 * Math.sin(Math.PI / cards))),
  );
}

// перетаскивание: сколько градусов поворота на 1px движения мышки,
// с какого сдвига (px) нажатие считается перетаскиванием, а не кликом,
// и насколько кольцо докручивается по инерции после отпускания
const DRAG_DEG_PER_PX = 0.25;
const DRAG_THRESHOLD = 6;
const DRAG_INERTIA = 0.3;
// скорость вращения: 6 гр. в секунду - полный оборот за 60 с
const SPIN_DEG_PER_SEC = 6;
// карта считается задней, когда повёрнута от зрителя больше чем на 90 гр.
// (косинус её угла меньше 0)
const BACK_FACING = 0;
// новая карта переворачивается, когда смотрит на игрока почти прямо:
// отклонение меньше ~20 гр. (косинус больше 0,94)
const FRONT_FACING = 0.94;

export default function InventoryRing({
  slots,
  paused = false,
  perRing = 10,
  onRevealed,
  className,
}: InventoryRingProps) {
  // режем ячейки на кольца по perRing: 1–10 сверху, 11–20 снизу
  const rings: InventorySlot[][] = [];
  for (let start = 0; start < slots.length; start += perRing) {
    rings.push(slots.slice(start, start + perRing));
  }
  const ringCount = rings.length;
  // угол между соседними картами: 360 гр. / 10 = 36 гр.
  const angle = 360 / perRing;
  const radius = ringRadius(perRing);

  // этаж, на который смотрим: 0 - верхний, 1 - нижний
  const [row, setRow] = useState(0);
  // новые карты, которые сейчас повёрнуты к игроку: им пора переворачиваться
  const [facingNew, setFacingNew] = useState<number[]>([]);
  // первая новая карта: кольцо повернёт её к игроку
  const firstNewIndex = slots.findIndex((slot) => slot.item?.isNew);
  const hasNew = firstNewIndex !== -1;

  // появилась другая новая карта - переходим на её этаж (меняем state
  // прямо во время рендера, как советует React, а не в эффекте)
  const [shownNewIndex, setShownNewIndex] = useState(-1);
  if (firstNewIndex !== shownNewIndex) {
    setShownNewIndex(firstNewIndex);
    if (firstNewIndex !== -1) setRow(Math.floor(firstNewIndex / perRing));
  }
  // предмет в крупном просмотре Inspect и карта, по которой кликнули
  const [inspected, setInspected] = useState<{
    item: ItemData;
    origin: HTMLElement;
  } | null>(null);

  // spin - угол от постоянного вращения
  // nudge / nudgeTarget - поворот трелками: nudge каждый кадр догоняет nudgeTarget, поэтому плавно.
  // speed - текущая скорость (0…1): при наведении плавно падает до 0.
  // Значения меняются 60 раз в секунду, поэтому хранятся в ref, а не в
  // state: так React не перерисовывает компонент на каждом кадре
  const spin = useRef<number[]>([]);
  const nudge = useRef<number[]>([]);
  const nudgeTarget = useRef<number[]>([]);
  const speed = useRef(1);
  const tracks = useRef<(HTMLDivElement | null)[]>([]);
  const hovered = useRef(false);
  // перетаскивание: кто тянет, откуда, скорость; null - никто не тянет
  const drag = useRef<{
    pointer: number;
    startX: number;
    lastX: number;
    lastTime: number;
    velocity: number;
    active: boolean;
  } | null>(null);
  const justDragged = useRef(false);
  const pausedRef = useRef(paused);
  const rowRef = useRef(row);
  const hasNewRef = useRef(hasNew);
  const facingKey = useRef("");

  // цикл анимации читает этаж и «есть новые» из ref
  useEffect(() => {
    rowRef.current = row;
    hasNewRef.current = hasNew;
  }, [row, hasNew]);

  // кольца стоят, пока открыт ItemView снаружи или Inspect внутри
  useEffect(() => {
    pausedRef.current = paused || inspected !== null;
  }, [paused, inspected]);

  useEffect(() => {
    const zeros = () => Array.from({ length: ringCount }, () => 0);
    spin.current = zeros();
    nudge.current = zeros();
    nudgeTarget.current = zeros();

    let frame = 0;
    let last = performance.now();
    const loop = (now: number) => {
      // сколько секунд прошло с прошлого кадра (не больше 0,1 -
      // чтобы после неактивной вкладки кольцо не прыгало)
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;

      // скорость плавно идёт к 1 (крутится) или к 0 (мышка над цилиндром,
      // открыт ItemView, есть неоткрытая новая карта, включено
      // «уменьшить движение»)
      const stop =
        hovered.current ||
        drag.current !== null ||
        pausedRef.current ||
        hasNewRef.current ||
        prefersReducedMotion();
      speed.current += ((stop ? 0 : 1) - speed.current) * Math.min(dt * 4, 1);

      // верхнее кольцо крутится влево, нижнее вправо
      spin.current = spin.current.map(
        (value, index) =>
          value +
          (index % 2 === 0 ? -1 : 1) * SPIN_DEG_PER_SEC * speed.current * dt,
      );
      // поворот стрелками догоняет цель (при reduced-motion сразу)
      const ease = prefersReducedMotion() ? 1 : Math.min(dt * 6, 1);
      nudge.current = nudge.current.map(
        (value, index) => value + (nudgeTarget.current[index] - value) * ease,
      );

      const nowFacing: number[] = [];
      tracks.current.forEach((track, index) => {
        if (!track) return;
        const turn = spin.current[index] + nudge.current[index];
        track.style.transform = `translateZ(${-radius}px) rotateY(${turn}deg)`;

        // Задние карты делаем inert - их нельзя навести, кликнуть и выбрать Tab
        Array.from(track.children).forEach((slot, slotIndex) => {
          const facing = Math.cos(((slotIndex * angle + turn) * Math.PI) / 180);
          const back = facing < BACK_FACING;
          const element = slot as HTMLElement;
          if (element.inert !== back) element.inert = back;

          // блик едет по стеклу, пока карта проходит перед игроком:
          // слева от центра он у левого края, справа - у правого
          if (!back) {
            const side = Math.sin(((slotIndex * angle + turn) * Math.PI) / 180);
            element.style.setProperty("--glare", side.toFixed(3));
          }

          // новая карта смотрит на игрока, и это этаж, на который смотрим
          const newId = element.dataset.newId;
          if (newId && index === rowRef.current && facing > FRONT_FACING) {
            nowFacing.push(Number(newId));
          }
        });
      });
      // React узнаёт о новых картах лицом к игроку, только когда список
      // поменялся, а не на каждом кадре
      const key = nowFacing.join(",");
      if (key !== facingKey.current) {
        facingKey.current = key;
        setFacingNew(nowFacing);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    return () => cancelAnimationFrame(frame);
  }, [ringCount, angle, radius]);

  // появилась новая карта: поворачиваем её кольцо так, чтобы она
  // встала прямо перед игроком (кратчайшим путём)
  useEffect(() => {
    if (firstNewIndex === -1) return;
    const ring = Math.floor(firstNewIndex / perRing);
    const index = firstNewIndex % perRing;

    const turnNow = spin.current[ring] + nudgeTarget.current[ring];
    // угол карты сейчас, приведённый к −180…180
    const offset = ((((index * angle + turnNow) % 360) + 540) % 360) - 180;
    nudgeTarget.current[ring] -= offset;
  }, [firstNewIndex, perRing, angle]);

  // стрелки крутят только то кольцо, на которое смотрим
  const turn = (direction: 1 | -1) => {
    nudgeTarget.current[row] += direction * angle;
  };

  // Перетаскивание мышкой или пальцем: кольцо крутится вслед за курсором
  // по своей траектории, после отпускания докручивается по инерции.
  // Пока сдвиг меньше DRAG_THRESHOLD, это обычный клик по карте.
  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    // стрелки и Inspect - свои кнопки, их не перетаскиваем
    const target = event.target as Element;
    if (target.closest(".ui-rings__nav, .ui-inspect")) return;
    drag.current = {
      pointer: event.pointerId,
      startX: event.clientX,
      lastX: event.clientX,
      lastTime: event.timeStamp,
      velocity: 0,
      active: false,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const state = drag.current;
    if (!state || event.pointerId !== state.pointer) return;

    if (!state.active) {
      if (Math.abs(event.clientX - state.startX) < DRAG_THRESHOLD) return;
      // это перетаскивание: дальнейшие события мышки идут к кольцу,
      // даже если курсор ушёл с него; клик по карте не сработает
      state.active = true;
      state.lastX = event.clientX;
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.dataset.dragging = "";
      return;
    }

    // поворот вслед за курсором: вправо - кольцо крутится вправо
    const degrees = (event.clientX - state.lastX) * DRAG_DEG_PER_PX;
    nudge.current[row] += degrees;
    nudgeTarget.current[row] += degrees;
    // скорость (гр./с) для инерции, сглаженная по последним движениям
    const seconds = Math.max(event.timeStamp - state.lastTime, 1) / 1000;
    state.velocity = state.velocity * 0.6 + (degrees / seconds) * 0.4;
    state.lastX = event.clientX;
    state.lastTime = event.timeStamp;
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLElement>) => {
    const state = drag.current;
    if (!state || event.pointerId !== state.pointer) return;
    drag.current = null;
    if (!state.active) return;

    // инерция: цель уходит дальше по скорости, nudge плавно догоняет
    const coast = Math.max(-180, Math.min(180, state.velocity * DRAG_INERTIA));
    nudgeTarget.current[row] += coast;
    // клик, который браузер пришлёт сразу за отпусканием, гасим;
    // следующий настоящий клик уже работает
    justDragged.current = true;
    window.setTimeout(() => (justDragged.current = false), 0);
    delete event.currentTarget.dataset.dragging;
  };

  // клик сразу после перетаскивания не открывает и не переворачивает карту
  const onClickCapture = (event: ReactMouseEvent<HTMLElement>) => {
    if (!justDragged.current) return;
    justDragged.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <section
      className={["ui-rings", className].filter(Boolean).join(" ")}
      aria-label="Коллекция предметов"
      // --ring-row: на какой этаж смотрим, по нему ui.css сдвигает сцену;
      // --ring-radius: радиус кольца под число карт
      style={
        { "--ring-row": row, "--ring-radius": `${radius}px` } as CSSProperties
      }
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onClickCapture={onClickCapture}
      // картинки предметов не тащатся браузером как файл
      onDragStart={(event) => event.preventDefault()}
      // наведение мышкой останавливает вращение, уход - запускает снова
      onMouseEnter={() => (hovered.current = true)}
      onMouseLeave={() => (hovered.current = false)}
    >
      <div className="ui-rings__stage">
        {/* scene сдвигается вверх на один этаж, когда смотрим вниз */}
        <div className="ui-rings__scene">
          {rings.map((ringSlots, ringIndex) => (
            <div
              key={ringIndex}
              className="ui-rings__floor"
              style={{ "--floor": ringIndex } as CSSProperties}
              // этаж, на который не смотрим, недоступен с клавиатуры и мышки
              inert={ringIndex !== row}
            >
              <div
                className="ui-rings__track"
                ref={(element) => {
                  tracks.current[ringIndex] = element;
                }}
              >
                {ringSlots.map((slot, index) => (
                  <div
                    key={slot.id}
                    className="ui-rings__slot"
                    // по data-new-id цикл находит новые карты
                    data-new-id={slot.item?.isNew ? slot.id : undefined}
                    // карта стоит на своём угле и вынесена на радиус
                    style={
                      { "--slot-angle": `${index * angle}deg` } as CSSProperties
                    }
                  >
                    {slot.item?.isNew ? (
                      <SealedFlip
                        item={slot.item}
                        isNew
                        reveal={facingNew.includes(slot.id)}
                        onRevealed={onRevealed}
                      />
                    ) : slot.item ? (
                      <OpenedCard
                        item={slot.item}
                        onOpen={(item, origin) =>
                          setInspected({ item, origin })
                        }
                      />
                    ) : (
                      <SealedFlip />
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ← → по бокам: крутят текущее кольцо */}
      <button
        type="button"
        className="ui-rings__nav"
        data-side="left"
        aria-label="Повернуть кольцо назад"
        onClick={() => turn(1)}
      >
        ←
      </button>
      <button
        type="button"
        className="ui-rings__nav"
        data-side="right"
        aria-label="Повернуть кольцо вперёд"
        onClick={() => turn(-1)}
      >
        →
      </button>

      {/* ↑ появляется на нижнем этаже, ↓ - пока есть этаж ниже */}
      {row > 0 && (
        <button
          type="button"
          className="ui-rings__nav"
          data-side="top"
          aria-label="Показать верхнее кольцо"
          onClick={() => setRow(row - 1)}
        >
          ↑
        </button>
      )}
      {row < ringCount - 1 && (
        <button
          type="button"
          className="ui-rings__nav"
          data-side="bottom"
          aria-label="Показать нижнее кольцо"
          onClick={() => setRow(row + 1)}
        >
          ↓
        </button>
      )}

      {inspected && (
        <InspectPortal
          item={inspected.item}
          origin={inspected.origin}
          onClose={() => setInspected(null)}
        />
      )}
    </section>
  );
}

// открытый предмет: кнопка с Portal Mini внутри
function OpenedCard({
  item,
  onOpen,
}: {
  item: ItemData;
  onOpen: (item: ItemData, origin: HTMLElement) => void;
}) {
  return (
    <button
      type="button"
      className="ui-ring-item"
      aria-label={`${item.name}: открыть крупно`}
      onClick={(event) => onOpen(item, event.currentTarget)}
    >
      <Portal item={item} />
    </button>
  );
}
