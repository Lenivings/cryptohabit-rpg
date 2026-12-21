import type { InputHTMLAttributes, ReactNode } from "react";
import "../../styles/ui.css";

// Chip - маленькая плашка-переключатель: сферы в форме, фильтры на доске
// Чипы с одинаковым name образуют группу, выбрать можно только один

// чип = радио/флажок под видом плашки; выбор держит сам input,
// поэтому чипы работают и в неуправляемой форме, и со state
type ChipProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "size"
> & {
  type?: "radio" | "checkbox";
  children: ReactNode;
};

export default function Chip({
  type = "radio",
  className,
  children,
  ...inputProps
}: ChipProps) {
  // <label> вокруг input: клик по плашке переключает спрятанный input,
  // а <span> рядом - это то, что видно на экране
  return (
    <label className={["ui-chip", className].filter(Boolean).join(" ")}>
      <input {...inputProps} className="ui-chip__input" type={type} />
      <span className="ui-chip__face">{children}</span>
    </label>
  );
}
