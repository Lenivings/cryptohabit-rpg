import { useState } from "react";
import {
  GlitchTitle,
  InventoryRing,
  ItemView,
  type ItemData,
} from "../components/ui";
import { itemIds, useOwnedItems } from "../hooks/useOwnedItems";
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

export default function Inventory() {
  // при открытии страницы выбран фильтр «Все»
  const [activeFilter, setActiveFilter] = useState<InventoryFilter>("all");

  // открытые предметы и их количество читаются из GuildRewards;
  // markSeen отмечает новый предмет увиденным после переворота карты
  const { owned: openedItems, counts, markSeen } = useOwnedItems();
  const openedCount = openedItems.length;

  // предмет в крупном просмотре (ItemView) и карта, по которой кликнули:
  // из неё окно вырастает и в неё уходит при закрытии; null - окно закрыто
  const [viewed, setViewed] = useState<ItemData | null>(null);
  const [origin, setOrigin] = useState<HTMLElement | null>(null);

  function openItem(item: ItemData, card: HTMLElement) {
    setViewed(item);
    setOrigin(card);
  }
  const viewedIndex = viewed
    ? openedItems.findIndex((item) => item.id === viewed.id)
    : -1;

  // ячейки колец: у открытого предмета есть данные, у закрытого только id
  const slots = itemIds.map((id) => ({
    id,
    item: openedItems.find((item) => item.id === id),
  }));

  // вкладка «все» показывает кольцо полной коллекции
  // фильтр по редкости оставляет в кольце только полученные предметы этой редкости
  const ringSlots =
    activeFilter === "all"
      ? slots
      : slots.filter(({ item }) => item?.rarity === activeFilter);

  const hasSingleRingItem = ringSlots.length === 1;

  return (
    <section className="inventory">
      <GlitchTitle className="inventory__title">Инвентарь</GlitchTitle>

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

      {/* на вкладке "все" два кольца показывают всю коллекцию
    фильтр по редкости оставляет только полученные предметы выбранной редкости */}
      <div className="inventory__ring">
        {ringSlots.length > 0 ? (
          <InventoryRing
            key={activeFilter}
            slots={ringSlots}
            perRing={Math.min(ringSlots.length, 10)}
            paused={viewed !== null || hasSingleRingItem}
            className={hasSingleRingItem ? "inventory__ring-single" : undefined}
            onRevealed={markSeen}
          />
        ) : (
          <p className="inventory__ring-empty" role="status">
            У тебя пока нет предметов этой редкости.
          </p>
        )}
      </div>

      <section
        className="inventory__collection"
        aria-labelledby="inventory-collection-title"
      >
        <div className="inventory__collection-header">
          <h2 id="inventory-collection-title">Коллекция</h2>

          <span className="inventory__collection-count">
            {openedCount} / {itemIds.length}
          </span>
        </div>

        <ul className="inventory__collection-grid" role="list">
          {slots.map(({ id, item }) =>
            // новый предмет остаётся «?», пока его карта не перевернётся в кольце
            item && !item.isNew ? (
              // открытый предмет: картинка в рамке редкости, клик - просмотр
              <li key={id} className="inventory__collection-item">
                <button
                  type="button"
                  className="inventory__collection-card"
                  data-rarity={item.rarity}
                  aria-label={`${item.name}: открыть просмотр`}
                  onClick={(event) => openItem(item, event.currentTarget)}
                >
                  <img src={item.image} alt="" />
                </button>
                <span className="inventory__collection-caption" data-opened>
                  {item.name}
                </span>
              </li>
            ) : (
              <li
                key={id}
                className="inventory__collection-item"
                aria-label={`Ячейка ${id}. Предмет закрыт`}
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
            ),
          )}
        </ul>
      </section>

      {/* крупный просмотр поверх страницы (фон и закрытие - внутри ItemView) */}
      {viewed && (
        <ItemView
          item={viewed}
          origin={origin}
          count={Number(counts.get(viewed.id) ?? 0n)}
          onClose={() => setViewed(null)}
          onPrev={
            viewedIndex > 0
              ? () => setViewed(openedItems[viewedIndex - 1])
              : undefined
          }
          onNext={
            viewedIndex < openedItems.length - 1
              ? () => setViewed(openedItems[viewedIndex + 1])
              : undefined
          }
        />
      )}
    </section>
  );
}
