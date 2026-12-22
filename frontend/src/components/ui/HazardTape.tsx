import "../../styles/ui.css";

// HazardTape - лента «осторожно» во всю ширину блока
// warning - жёлто-чёрная: дедлайн прошёл, квест провален;
// draw - лавандовая с рамкой сверху и снизу: ничья (Expired)

export type HazardTapeTone = "warning" | "draw";

type HazardTapeProps = {
  tone?: HazardTapeTone;
  // тряхнуть ленту один раз при появлении (квест провален)
  shake?: boolean;
  className?: string;
};

export default function HazardTape({
  tone = "warning",
  shake = false,
  className,
}: HazardTapeProps) {
  return (
    <div
      className={["ui-hazard", className].filter(Boolean).join(" ")}
      data-tone={tone}
      data-shake={shake || undefined}
      aria-hidden="true"
    />
  );
}
