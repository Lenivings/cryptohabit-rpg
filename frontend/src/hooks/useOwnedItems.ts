import { useQuery } from "@tanstack/react-query";
import { useAccount, useReadContract, useWatchContractEvent } from "wagmi";
import { hardhat, sepolia } from "wagmi/chains";
import {
  itemFromMetadata,
  type ItemData,
  type ItemMetadata,
} from "../components/ui";
import { contractAddresses, guildRewardsAbi } from "../config/contracts";
import { useSeenItems } from "./useSeenItems";

// все предметы коллекции: токены ERC-1155 с номерами 1–20
export const itemIds = Array.from({ length: 20 }, (_, index) => index + 1);

// метаданные всех 20 предметов из public/metadata/{id}.json
export function useItemMetadata() {
  return useQuery({
    queryKey: ["item-metadata"],
    queryFn: () =>
      Promise.all(
        itemIds.map(async (id) => {
          const response = await fetch(`/metadata/${id}.json`);
          const meta = (await response.json()) as ItemMetadata;
          return itemFromMetadata(id, meta);
        }),
      ),
    staleTime: Infinity,
  });
}

// какие предметы есть у подключённого кошелька и сколько штук каждого
export function useOwnedItems() {
  const { address, chainId } = useAccount();

  // адрес GuildRewards берётся из конфига сети кошелька
  const guildRewards =
    chainId === hardhat.id || chainId === sepolia.id
      ? contractAddresses[chainId].guildRewards
      : undefined;

  // balanceOfBatch за один вызов возвращает баланс по каждому id:
  // первый массив - адрес игрока 20 раз, второй - номера токенов
  const { data: balances, refetch } = useReadContract({
    address: guildRewards,
    abi: guildRewardsAbi,
    chainId,
    functionName: "balanceOfBatch",
    args: address
      ? [itemIds.map(() => address), itemIds.map((id) => BigInt(id))]
      : undefined,
    query: { enabled: Boolean(address && guildRewards) },
  });

  // новый предмет выдан этому кошельку (квест выполнен) - балансы
  // перечитываются сразу, без перезагрузки страницы
  useWatchContractEvent({
    address: guildRewards,
    abi: guildRewardsAbi,
    chainId,
    eventName: "ItemAwarded",
    args: address ? { player: address } : undefined,
    enabled: Boolean(address && guildRewards),
    onLogs: () => {
      void refetch();
    },
  });

  const { data: allItems } = useItemMetadata();
  const { seen, markSeen } = useSeenItems();

  // сколько штук каждого предмета: id -> количество
  const counts = new Map(
    itemIds.map((id, index) => [id, balances?.[index] ?? 0n]),
  );

  // открытые предметы - те, которых больше нуля, по порядку id
  // isNew - предмет есть, но игрок его ещё не видел (useSeenItems)
  const owned: ItemData[] = (allItems ?? [])
    .filter((item) => (counts.get(item.id) ?? 0n) > 0n)
    .map((item) => ({ ...item, isNew: !seen.has(item.id) }));

  return { owned, counts, refetch, markSeen };
}