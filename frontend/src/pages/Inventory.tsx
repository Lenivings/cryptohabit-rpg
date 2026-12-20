import { useState } from "react";
import "../styles/inventory.css";

// для каждого фильтра задаются ключ и подпись
const inventoryFilters = [
  { id: "all", label: "Все" },
  { id: "common", label: "Обычные" },
  { id: "rare", label: "Редкие" },
  { id: "epic", label: "Эпические" },
] as const;

// допустимые значения берутся из списка фильтров
type InventoryFilter = (typeof inventoryFilters)[number]["id"];

// значение all используется только для фильтра
type ItemRarity = Exclude<InventoryFilter, "all">;

// до подключения данных список открытых предметов пуст
const openedItems: { rarity: ItemRarity }[] = [];

// номера ячеек используются для ключей и доступных подписей
const collectionSlots = Array.from({ length: 20 }, (_, index) => index + 1);

export default function Inventory() {
  // при открытии страницы выбран фильтр «Все»
  const [activeFilter, setActiveFilter] = useState<InventoryFilter>("all");
  const openedCount = openedItems.length;

  return (
    <section className="inventory">
      <h1 className="inventory__title">Инвентарь</h1>

      <p className="inventory__summary">
        Открыто {openedCount} из 20 предметов. Закрытые карты откроются, когда
        выпадут за успешный квест.
      </p>

      <div
        className="inventory__filters"
        role="group"
        aria-label="Фильтры по редкости"
      >
        {inventoryFilters.map(({ id, label }) => {
          // признак выбора используется для подсветки и озвучивания кнопки
          const isActive = id === activeFilter;

          // для фильтра «Все» учитываются все открытые предметы
          const count =
            id === "all"
              ? openedCount
              : openedItems.filter((item) => item.rarity === id).length;

          return (
            <button
              key={id}
              className="inventory__filter"
              type="button"
              aria-pressed={isActive}
              onClick={() => setActiveFilter(id)}
            >
              {label} · {count}
            </button>
          );
        })}
      </div>

      <div className="inventory__ring">
        <p className="inventory__ring-empty">Пока нет открытых предметов.</p>
      </div>

      <section
        className="inventory__collection"
        aria-labelledby="inventory-collection-title"
      >
        <div className="inventory__collection-header">
          <h2 id="inventory-collection-title">Коллекция</h2>

          <span className="inventory__collection-count">
            {openedCount} / {collectionSlots.length}
          </span>
        </div>

        <ul className="inventory__collection-grid" role="list">
          {collectionSlots.map((slot) => (
            <li
              key={slot}
              className="inventory__collection-item"
              aria-label={`Ячейка ${slot}. Предмет закрыт`}
            >
              <span className="inventory__collection-card" aria-hidden="true">
                ?
              </span>
              <span
                className="inventory__collection-caption"
                aria-hidden="true"
              >
                ???
              </span>
            </li>
          ))}
        </ul>
      </section>
    </section>
  );
}
