import { useSyncExternalStore } from "react";

// Включено ли в системе «уменьшить движение» (prefers-reduced-motion).
// Один MediaQueryList на всё приложение: его можно спрашивать хоть
// на каждом кадре анимации.

const query =
  typeof window === "undefined"
    ? null
    : window.matchMedia("(prefers-reduced-motion: reduce)");

// проверка «прямо сейчас» - для таймеров и requestAnimationFrame
export function prefersReducedMotion() {
  return query?.matches ?? false;
}

function subscribe(onChange: () => void) {
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}

// хук для разметки: компонент перерисуется, если настройку переключат
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, prefersReducedMotion, () => false);
}