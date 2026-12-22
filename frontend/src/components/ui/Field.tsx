import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import "../../styles/ui.css";

// Field - поле ввода из Figma: подпись сверху, рамка, подсказка снизу.
// Все обычные свойства input (name, placeholder, required…) передаются внутрь

type FieldOwnProps = {
  // подпись над полем (капсом)
  label: ReactNode;
  // подпись видна только экранному диктору (#, у списка судей)
  hideLabel?: boolean;
  // серый текст под полем
  hint?: ReactNode;
  // текст ошибки под полем - рамка становится красной
  error?: ReactNode;
  // красная рамка без текста под полем (ошибка показана рядом)
  invalid?: boolean;
  // то, что стоит внутри рамки справа: GOLD, галочка, «Ур. 1»
  suffix?: ReactNode;
  // для чисел и адресов (ставка, дедлайн, судьи)
  mono?: boolean;
  className?: string;
};

// однострочное поле - <input>
type InputFieldProps = FieldOwnProps &
  Omit<InputHTMLAttributes<HTMLInputElement>, "className"> & {
    multiline?: false;
  };

// с multiline поле становится <textarea>
type TextareaFieldProps = FieldOwnProps &
  Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "className"> & {
    multiline: true;
  };

export type FieldProps = InputFieldProps | TextareaFieldProps;

export default function Field(props: FieldProps) {
  // свои настройки забираем, остальное (name, required…) уходит в controlProps
  const {
    label,
    hideLabel = false,
    hint,
    error,
    invalid,
    suffix,
    mono = false,
    className,
    multiline,
    id,
    ...controlProps
  } = props;

  // id нужен, чтобы связать подпись с полем; если его не передали,
  // React генерирует уникальный сам
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const hasError = Boolean(error) || Boolean(invalid);

  // подсказка и ошибка озвучиваются вместе с полем
  const describedBy =
    [
      controlProps["aria-describedby"],
      hint ? hintId : undefined,
      error ? errorId : undefined,
    ]
      .filter(Boolean)
      .join(" ") || undefined;

  // общие свойства для input и textarea
  const sharedProps = {
    id: controlId,
    className: "ui-field__control",
    "aria-describedby": describedBy,
    "aria-invalid": hasError || undefined,
  };

  return (
    <div
      className={["ui-field", className].filter(Boolean).join(" ")}
      data-multiline={multiline || undefined}
      data-mono={mono || undefined}
    >
      {/* клик по подписи ставит курсор в поле */}
      <label
        className={hideLabel ? "ui-sr-only" : "ui-field__label"}
        htmlFor={controlId}
      >
        {label}
      </label>

      {/* рамка общая для поля и приписки справа, поэтому GOLD стоит внутри неё */}
      <div className="ui-field__box" data-error={hasError || undefined}>
        {multiline ? (
          <textarea
            {...(controlProps as TextareaHTMLAttributes<HTMLTextAreaElement>)}
            {...sharedProps}
          />
        ) : (
          <input
            {...(controlProps as InputHTMLAttributes<HTMLInputElement>)}
            {...sharedProps}
          />
        )}
        {suffix && <span className="ui-field__suffix">{suffix}</span>}
      </div>

      {error && (
        <p className="ui-field__error" id={errorId}>
          {error}
        </p>
      )}
      {hint && (
        <div className="ui-field__hint" id={hintId}>
          {hint}
        </div>
      )}
    </div>
  );
}
