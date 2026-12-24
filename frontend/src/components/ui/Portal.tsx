import type { CSSProperties } from "react";
import { rarityLabels, type ItemData } from "./itemMetadata";
import "../../styles/ui.css";

// Portal - карта-портал предмета из Figma (компонент Portal).
// Пример: <Portal item={item} /> или <Portal item={item} size="lg" quest="…" />
// Окно-комната цвета редкости, в ней картинка предмета, сверху
// стеклянная панель с названием, снизу - с характеристиками, над
// картой тег редкости.
// Комната - настоящий CSS 3D (без three.js и без картинки): 5 граней
// (задняя стена, пол, потолок, 2 стены) в контейнере с perspective и
// preserve-3d. Сетка - повторяющийся градиент, на задней стене точки
// dot-tile.png и свечение; всё берёт цвет из --rarity-*.
// size="sm" (220×320) - карта в карусели (Figma: Mini);
// size="md" (303×440) - портал в ItemView;
// size="lg" (430×625) - крупный просмотр Inspect: стекло с размытием
// и строка «За квест: …».
// Все размеры в ui.css умножаются на --u, поэтому md и lg - тот же
// портал, увеличенный в 1,376 и 1,953 раза, как в Figma.
// sm плоский: задняя стена стоит прямо в окне, по стеклу едет блик.
// md и lg раскрываются: стена уезжает вглубь (ui-portal-deepen в ui.css).
// Наклон и параллакс: usePortalTilt ставит на обёртку --tilt-x/--tilt-y
// (градусы) и --px/--py (−0.5…0.5): точка взгляда в комнате уезжает от
// курсора, предмет и панели сдвигаются меньше стен, блик идёт за наклоном.

export type PortalSize = "sm" | "md" | "lg";

type PortalProps = {
  item: ItemData;
  size?: PortalSize;
  // название квеста, за который выдан предмет (только для lg)
  quest?: string;
  className?: string;
  style?: CSSProperties;
};

// грани комнаты: задняя стена, пол, потолок, левая и правая стены
const faces = ["back", "floor", "ceiling", "left", "right"] as const;

export default function Portal({
  item,
  size = "sm",
  quest,
  className,
  style,
}: PortalProps) {
  // строка характеристик: «Дисциплина +10 · Сила воли +5»
  const statsLine = item.stats
    .map((stat) => `${stat.label} +${stat.value}`)
    .join(" · ");

  // span вместо div: портал можно класть внутрь button
  return (
    <span
      className={["ui-portal", className].filter(Boolean).join(" ")}
      data-rarity={item.rarity}
      data-size={size}
      style={style}
    >
      <span className="ui-portal__window">
        {/* комната: 5 граней в 3D */}
        <span className="ui-portal__room">
          <span className="ui-portal__box">
            {faces.map((face) => (
              <span key={face} className="ui-portal__face" data-face={face} />
            ))}
          </span>
        </span>
        <img className="ui-portal__art" src={item.image} alt="" />
        <span className="ui-portal__glare" />
      </span>
      <span className="ui-portal__panel ui-portal__panel--name">
        {item.name}
      </span>
      <span className="ui-portal__panel ui-portal__panel--info">
        {size === "lg" && quest && (
          <span className="ui-portal__quest">За квест: {quest}</span>
        )}
        <span className="ui-portal__stats">{statsLine}</span>
      </span>
      <span className="ui-portal__tag">{rarityLabels[item.rarity]}</span>
    </span>
  );
}
