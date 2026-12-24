import { useEffect, type RefObject } from "react";
import { prefersReducedMotion } from "./useReducedMotion";

// usePortalTilt - портал наклоняется за курсором, а пока курсора нет,
// медленно покачивается сам, и по стеклу ходит блик.
// target - обёртка вокруг Portal: на неё каждый кадр ставятся --tilt-x,
// --tilt-y (градусы) и --px, --py (от -0.5 до 0.5), их читает ui.css.
// area - где следить за курсором; без неё - весь экран. Если area есть,
// портал без курсора не качается, а возвращается в ровное положение.
// Наклон идёт к цели плавно, на 10% пути за кадр при 60 кадрах в секунду.
// Только мышью; при «уменьшить движение» портал стоит ровно.

// наклон в каждую сторону, градусов
const TILT = 8;

export function usePortalTilt(
  target: RefObject<HTMLElement | null>,
  area?: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    // положение курсора от -0.5 до 0.5; null - курсора ещё нет
    let pointer: { x: number; y: number } | null = null;
    let x = 0;
    let y = 0;

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const box =
        area?.current?.getBoundingClientRect() ??
        new DOMRect(0, 0, window.innerWidth, window.innerHeight);
      const px = (event.clientX - box.left) / box.width - 0.5;
      const py = (event.clientY - box.top) / box.height - 0.5;
      const inside = Math.abs(px) <= 0.5 && Math.abs(py) <= 0.5;
      pointer = inside ? { x: px, y: py } : null;
    };
    const onLeave = () => (pointer = null);

    let frame = 0;
    const start = performance.now();
    let last = start;
    const loop = (now: number) => {
      const dt = Math.min(Math.max(now - last, 0) / 1000, 0.1);
      last = now;
      const element = target.current;
      if (element && !prefersReducedMotion()) {
        const time = Math.max(now - start, 0);
        const goal =
          pointer ??
          (area
            ? { x: 0, y: 0 }
            : {
                x: Math.sin(time / 1600) * 0.4,
                y: Math.sin(time / 2200) * 0.25,
              });
        // при любой частоте экрана скорость одинаковая
        const step = 1 - Math.pow(0.9, dt * 60);
        x += (goal.x - x) * step;
        y += (goal.y - y) * step;
        element.style.setProperty(
          "--tilt-x",
          `${(-y * TILT * 2).toFixed(3)}deg`,
        );
        element.style.setProperty(
          "--tilt-y",
          `${(x * TILT * 2).toFixed(3)}deg`,
        );
        element.style.setProperty("--px", x.toFixed(4));
        element.style.setProperty("--py", y.toFixed(4));
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    // слушаем всё окно, а область измеряем на каждом движении: при листании
    // предметов в ItemView обёртка портала создаётся заново
    const page = document.documentElement;
    window.addEventListener("pointermove", onMove);
    page.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      page.removeEventListener("pointerleave", onLeave);
    };
  }, [target, area]);
}
