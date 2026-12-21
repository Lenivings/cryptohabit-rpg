import type { ElementType } from "react";
import "../../styles/ui.css";

// GlitchTitle - крупный заголовок страницы с глитчем
// Белый текст + голубая и розовая копии (::before и ::after в ui.css)
// Копии берут текст из data-text и появляются раз в 3,2 с на ~0,2 с:
// 5 кадров, переходы рывком (steps). Шрифт и размер задаёт класс
// страницы, компонент добавляет только эффект. Копии скрыты от
// экранного диктора, он читает заголовок один раз

type GlitchTitleProps = {
  children: string;
  // какой тег: по умолчанию h1
  as?: ElementType;
  className?: string;
  id?: string;
};

export default function GlitchTitle({
  children,
  as: Tag = "h1",
  className,
  id,
}: GlitchTitleProps) {
  return (
    <Tag
      id={id}
      className={["ui-glitch", className].filter(Boolean).join(" ")}
      data-text={children}
    >
      {children}
    </Tag>
  );
}
