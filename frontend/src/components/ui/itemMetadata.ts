// Данные предмета для ItemView и перевод из JSON-метаданных
// (frontend/public/metadata/{id}.json, формат ERC-1155: name, description,
// image, attributes)

export type ItemRarity = "common" | "rare" | "epic";

export type ItemStat = { label: string; value: number };

export type ItemData = {
  id: number;
  name: string;
  description: string;
  image: string;
  rarity: ItemRarity;
  sphere: string;
  stats: ItemStat[];
  isNew?: boolean;
};

// JSON лежит в public/metadata
export type ItemMetadata = {
  name: string;
  description: string;
  image: string;
  attributes: { trait_type: string; value: string | number }[];
};

// подписи редкости на карточке (тег «ЭПИЧЕСКИЙ» и плашка справа)
export const rarityLabels: Record<ItemRarity, string> = {
  common: "Обычный",
  rare: "Редкий",
  epic: "Эпический",
};

// в JSON редкость записана словом в женском роде («Эпическая»)
const rarityByValue: Record<string, ItemRarity> = {
  Обычная: "common",
  Редкая: "rare",
  Эпическая: "epic",
};

// собирает ItemData из JSON: «Редкость» и «Сфера» - отдельные поля,
// все числовые атрибуты становятся характеристиками
export function itemFromMetadata(id: number, meta: ItemMetadata): ItemData {
  const text = (trait: string) =>
    String(meta.attributes.find((a) => a.trait_type === trait)?.value ?? "");

  return {
    id,
    name: meta.name,
    description: meta.description,
    image: meta.image,
    rarity: rarityByValue[text("Редкость")] ?? "common",
    sphere: text("Сфера"),
    stats: meta.attributes
      .filter((a) => typeof a.value === "number")
      .map((a) => ({ label: a.trait_type, value: Number(a.value) })),
  };
}