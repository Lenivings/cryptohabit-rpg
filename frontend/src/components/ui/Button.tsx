import type {
  AnchorHTMLAttributes,
  ButtonHTMLAttributes,
  ReactNode,
} from "react";
import "../../styles/ui.css";

// Button (02 Components)
// Внешний вид задают data-атрибуты, сами стили лежат в styles/ui.css

// варианты из Figma:        основная,  золотая,  вторичная  и опасная
export type ButtonVariant = "primary" | "gold" | "secondary" | "danger";

type CommonProps = {
  variant?: ButtonVariant;
  // пока идёт транзакция, кнопка заблокирована и показывает индикатор
  loading?: boolean;
  // подпись на время загрузки
  loadingLabel?: ReactNode;
  fullWidth?: boolean;
  children: ReactNode;
};

// обычная кнопка: принимает всё, что принимает <button> (onClick, type, disabled)
type ButtonAsButton = CommonProps &
  ButtonHTMLAttributes<HTMLButtonElement> & { href?: undefined };

// со ссылкой кнопка становится тегом <a>, оформление то же
type ButtonAsLink = CommonProps &
  AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

export type ButtonProps = ButtonAsButton | ButtonAsLink;

export default function Button(props: ButtonProps) {
  // свои настройки забираем, всё остальное (onClick, href, aria-…) уходит в rest
  const {
    variant = "primary",
    loading = false,
    loadingLabel,
    fullWidth = false,
    className,
    children,
    ...rest
  } = props;

  const classes = ["ui-button", className].filter(Boolean).join(" ");

  // содержимое одинаковое для <button> и <a>: квадратик загрузки + подпись
  const content = (
    <>
      {loading && <span className="ui-button__spinner" aria-hidden="true" />}
      <span className="ui-button__label">
        {loading && loadingLabel ? loadingLabel : children}
      </span>
    </>
  );

  // по этим атрибутам ui.css выбирает цвет и состояние кнопки
  const dataAttributes = {
    "data-variant": variant,
    "data-loading": loading || undefined,
    "data-full-width": fullWidth || undefined,
  };

  // есть href - рисуем ссылку, она переходит на другой экран (#quest/1 и тд)
  if (rest.href !== undefined) {
    const linkProps = rest as AnchorHTMLAttributes<HTMLAnchorElement>;

    return (
      <a
        {...linkProps}
        {...dataAttributes}
        className={classes}
        aria-busy={loading || undefined}
      >
        {content}
      </a>
    );
  }

  const {
    type = "button",
    disabled,
    ...buttonProps
  } = rest as ButtonHTMLAttributes<HTMLButtonElement>;

  return (
    <button
      {...buttonProps}
      {...dataAttributes}
      type={type}
      className={classes}
      // во время загрузки нажать второй раз нельзя - не будет двух транзакций
      disabled={disabled || loading}
      aria-busy={loading || undefined}
    >
      {content}
    </button>
  );
}