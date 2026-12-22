import type { HTMLAttributes, ReactNode } from "react";
import "../../styles/ui.css";

// AngledBanner - скошенная плашка с цветной тенью из Figma.
// Где используется: «Квест выполнен!», «Квест провален», ставка в заголовке
// квеста, «Новый предмет», «Голос принят!», баннеры уровня в профиле

export type AngledBannerTone = "magenta" | "gold" | "danger" | "draw";
export type AngledBannerSize = "lg" | "md" | "sm";

type AngledBannerProps = HTMLAttributes<HTMLSpanElement> & {
  tone?: AngledBannerTone;
  size?: AngledBannerSize;
  children: ReactNode;
};

export default function AngledBanner({
  tone = "magenta",
  size = "lg",
  className,
  children,
  ...rest
}: AngledBannerProps) {
  // сама плашка и тень рисуются в ui.css псевдоэлементами ::before/::after,
  // в разметке остаётся только текст
  return (
    <span
      {...rest}
      className={["ui-banner", className].filter(Boolean).join(" ")}
      data-tone={tone}
      data-size={size}
    >
      {children}
    </span>
  );
}