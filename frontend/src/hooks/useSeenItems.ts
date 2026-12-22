import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useAccount } from "wagmi";

// Какие предметы игрок уже видел в инвентаре
// Список id хранится в localStorage отдельно для каждой сети и кошелька
// Предмет, который есть у кошелька, но которого нет в списке - новый
// (isNew): в кольце инвентаря он сам переворачивается.
// Если списка ещё нет (первый заход с этого браузера), новыми считаются
// все полученные предметы - игрок один раз откроет их все.

// событие внутри вкладки: localStorage сам сообщает только о других вкладках
const changeEvent = "cryptohabit-rpg:seen-items";

function storageKey(chainId: number, address: string) {
  return `cryptohabit-rpg:seen-items:${chainId}:${address.toLowerCase()}`;
}

function readIds(key: string): number[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value.filter(Number.isInteger) : [];
  } catch {
    // испорченная запись: считаем, что ничего не видели
    return [];
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(changeEvent, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(changeEvent, onChange);
  };
}

export function useSeenItems() {
  const { address, chainId } = useAccount();
  const key = address && chainId ? storageKey(chainId, address) : null;

  // строка из localStorage: React перерисует компонент, только когда она
  // изменится (сравнение строк, а не новых массивов)
  const raw = useSyncExternalStore(subscribe, () =>
    key ? localStorage.getItem(key) : null,
  );

  const seen = useMemo(
    () => new Set(key && raw ? readIds(key) : []),
    // raw в зависимостях: по нему понятно, что список поменялся
    [key, raw],
  );

  // отметить предмет увиденным (после переворота карты)
  const markSeen = useCallback(
    (id: number) => {
      if (!key) return;
      const ids = readIds(key);
      if (ids.includes(id)) return;
      localStorage.setItem(
        key,
        JSON.stringify([...ids, id].sort((a, b) => a - b)),
      );
      window.dispatchEvent(new Event(changeEvent));
    },
    [key],
  );

  return { seen, markSeen };
}
