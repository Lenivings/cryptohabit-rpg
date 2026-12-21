import { useEffect, useState } from "react";

// CountUp - число, которое набегает от 0 до value (около 600 мс)
// Используется в блоке итога квеста: +144 GOLD / +18 XP / +10 HP
// Ширина цифр не прыгает: в ui.css у .ui-count стоит tabular-nums
// При «уменьшить движение» сразу показывает конечное число

type CountUpProps = {
  value: number;
  // знак или текст перед числом: "+" или "−"
  prefix?: string;
  // текст после числа: " GOLD", " XP"
  suffix?: string;
  // сколько знаков после запятой
  decimals?: number;
  duration?: number;
};

export default function CountUp({
  value,
  prefix = "",
  suffix = "",
  decimals = 0,
  duration = 600,
}: CountUpProps) {
  const [shown, setShown] = useState(0);

  useEffect(() => {
    // при reduced-motion анимации нет: первый же кадр ставит конечное число
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const start = performance.now();
    let frame = 0;

    const tick = () => {
      // время считаем от того же performance.now(), что и start
      const elapsed = performance.now() - start;
      const progress = reduce.matches
        ? 1
        : Math.min(Math.max(elapsed / duration, 0), 1);
      // ease-out: в начале быстро, к концу медленнее
      const eased = 1 - (1 - progress) ** 3;
      setShown(value * eased);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frame);
  }, [value, duration]);

  return (
    <span className="ui-count">
      {prefix}
      {shown.toLocaleString("ru-RU", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
      {suffix}
    </span>
  );
}
