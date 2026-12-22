import "../../styles/ui.css";

// HazardTape - лента «осторожно» во всю ширину блока
// warning - жёлто-чёрная: дедлайн прошёл, квест провален;
// draw - лавандовая с рамкой сверху и снизу: ничья

export type HazardTapeTone = "warning" | "draw";

type HazardTapeProps = {
  tone?: HazardTapeTone;
  className?: string;
};

export default function HazardTape({
  tone = "warning",
  className,
}: HazardTapeProps) {
  return (
    <div
      className={["ui-hazard", className].filter(Boolean).join(" ")}
      data-tone={tone}
      aria-hidden="true"
    />
  );
}