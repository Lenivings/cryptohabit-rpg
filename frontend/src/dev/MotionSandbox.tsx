import { useEffect, useState, type ReactNode } from "react";
import "../styles/inventory.css";
import {
  AngledBanner,
  Button,
  CountUp,
  GlitchTitle,
  HazardTape,
  InventoryRing,
  ItemView,
  LootReveal,
  Portal,
  SealedFlip,
  itemFromMetadata,
  useReducedMotion,
  type ItemData,
  type ItemMetadata,
} from "../components/ui";
import "./motion-sandbox.css";

// Песочница анимаций (#80): все анимированные компоненты на одной
// странице, без кошелька и контрактов - предметы берутся из
// public/metadata. Открывается только в dev: /motion.html.
// Кнопка «Повторить» у раздела пересоздаёт его, чтобы анимация
// проигралась заново.

const demoIds = [3, 7, 11, 14, 17, 20];

function Section({ title, children }: { title: string; children: ReactNode }) {
  // key меняется - React создаёт раздел заново, анимации стартуют сначала
  const [run, setRun] = useState(0);
  return (
    <section className="sandbox__section">
      <header className="sandbox__head">
        <h2>{title}</h2>
        <Button variant="secondary" onClick={() => setRun((n) => n + 1)}>
          Повторить
        </Button>
      </header>
      <div key={run} className="sandbox__body">
        {children}
      </div>
    </section>
  );
}

export default function MotionSandbox() {
  const reduced = useReducedMotion();
  const [items, setItems] = useState<ItemData[]>([]);
  const [viewed, setViewed] = useState<ItemData | null>(null);
  const [loot, setLoot] = useState<ItemData | null>(null);
  const [seen, setSeen] = useState<number[]>([]);

  useEffect(() => {
    Promise.all(
      demoIds.map(async (id) => {
        const response = await fetch(`/metadata/${id}.json`);
        return itemFromMetadata(id, (await response.json()) as ItemMetadata);
      }),
    ).then(setItems);
  }, []);

  const [common, , rare, , epic] = items;
  // кольцо: 6 полученных предметов, 17 и 20 - новые (перевернутся сами)
  const slots = Array.from({ length: 20 }, (_, index) => {
    const item = items.find(({ id }) => id === index + 1);
    return {
      id: index + 1,
      item: item && {
        ...item,
        isNew: item.id >= 17 && !seen.includes(item.id),
      },
    };
  });

  return (
    <main className="sandbox">
      <GlitchTitle>Песочница анимаций</GlitchTitle>
      <p className="sandbox__note">
        prefers-reduced-motion: {reduced ? "включено" : "выключено"} (DevTools →
        Rendering → Emulate CSS media feature)
      </p>

      <Section title="GlitchTitle">
        <GlitchTitle as="h2" className="sandbox__glitch">
          Доска квестов
        </GlitchTitle>
      </Section>

      <Section title="AngledBanner и HazardTape">
        <div className="sandbox__row">
          <AngledBanner>Квест выполнен!</AngledBanner>
          <AngledBanner tone="gold">120 GOLD</AngledBanner>
          <AngledBanner tone="danger">Квест провален</AngledBanner>
          <AngledBanner tone="draw" size="sm">
            Ничья
          </AngledBanner>
        </div>
        <HazardTape />
        <HazardTape shake />
        <HazardTape tone="draw" />
      </Section>

      <Section title="CountUp">
        <div className="sandbox__row sandbox__numbers">
          <CountUp value={144} prefix="+" suffix=" GOLD" />
          <CountUp value={18} prefix="+" suffix=" XP" />
          <CountUp value={120} prefix="−" suffix=" GOLD" />
        </div>
      </Section>

      <Section title="SealedFlip">
        <div className="sandbox__row">
          <SealedFlip />
          {rare && <SealedFlip item={rare} isNew />}
          {epic && <SealedFlip item={epic} isNew />}
        </div>
      </Section>

      <Section title="Portal sm / md">
        <div className="sandbox__row">
          {items.slice(0, 3).map((item) => (
            <Portal key={item.id} item={item} />
          ))}
          {epic && <Portal item={epic} size="md" />}
        </div>
      </Section>

      <Section title="InventoryRing (клик по порталу - Inspect)">
        <div className="inventory__ring">
          <InventoryRing
            slots={slots}
            paused={viewed !== null}
            onRevealed={(id) => setSeen((ids) => [...ids, id])}
          />
        </div>
      </Section>

      <Section title="ItemView и LootReveal">
        <div className="sandbox__row">
          {common && (
            <Button variant="secondary" onClick={() => setViewed(common)}>
              Открыть ItemView
            </Button>
          )}
          {items.map((item) => (
            <Button
              key={item.id}
              variant={item.rarity === "epic" ? "gold" : "primary"}
              onClick={() => setLoot(item)}
            >
              LootReveal · {item.name}
            </Button>
          ))}
        </div>
      </Section>

      {viewed && (
        <ItemView item={viewed} count={1} onClose={() => setViewed(null)} />
      )}
      {loot && (
        <LootReveal
          item={loot}
          quest="Пушить код с тестами каждый день"
          stats={{ xp: 18, hp: 10, levelFrom: 2, levelTo: 3 }}
          onClose={() => setLoot(null)}
        />
      )}
    </main>
  );
}