import { flushSync } from "react-dom";
import { prefersReducedMotion } from "./useReducedMotion";

// Переходы между экранами через View Transitions API, без библиотек
// withViewTransition: браузер снимает «кадр» старого экрана,
// update() синхронно перерисовывает React (flushSync), и браузер
// анимирует старый кадр в новый. 
// Анимации - в motion.css 

// общий view-transition-name карточки квеста и заголовка страницы квеста:
// заголовок «перелетает» из карточки на доске в шапку страницы и обратно
export function questTitleTransitionName(id: bigint) {
  return `quest-title-${id}`;
}

export function withViewTransition(update: () => void) {
  if (!document.startViewTransition || prefersReducedMotion()) {
    update();
    return;
  }
  document.startViewTransition(() => {
    flushSync(update);
  });
}