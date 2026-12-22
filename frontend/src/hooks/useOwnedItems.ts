import { useQuery } from "@tanstack/react-query";
import { useAccount, usePublicClient, useReadContract } from "wagmi";
import { hardhat, sepolia } from "wagmi/chains";
import {
  itemFromMetadata,
  type ItemData,
  type ItemMetadata,
} from "../components/ui";
import { contractAddresses, guildRewardsAbi } from "../config/contracts";

// все предметы коллекции: токены ERC-1155 с номерами 1–20
export const itemIds = Array.from({ length: 20 }, (_, index) => index + 1);

// метаданные всех 20 предметов из public/metadata/{id}.json
function useItemMetadata() {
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

  const { data: allItems } = useItemMetadata();

  // сколько штук каждого предмета: id -> количество
  const counts = new Map(
    itemIds.map((id, index) => [id, balances?.[index] ?? 0n]),
  );

  // открытые предметы - те, которых больше нуля, по порядку id
  const owned: ItemData[] = (allItems ?? []).filter(
    (item) => (counts.get(item.id) ?? 0n) > 0n,
  );

  return {
    owned,
    catalog: allItems,
    counts,
    refetch,
    isLoaded: balances !== undefined && allItems !== undefined,
  };
}

export function useItemAwards() {
  const { address: player, chainId } = useAccount();
  const client = usePublicClient({ chainId });
  const guildRewards =
    chainId === hardhat.id || chainId === sepolia.id
      ? contractAddresses[chainId].guildRewards
      : undefined;

  return useQuery({
    // история наград хранится отдельно для каждого кошелька и деплоя
    queryKey: ["item-awards", chainId, guildRewards, player],
    enabled: Boolean(client && guildRewards && player),

    queryFn: async () => {
      if (!client || !guildRewards || !player) {
        throw new Error("История наград недоступна в выбранной сети.");
      }

      const awards = await client.getContractEvents({
        address: guildRewards,
        abi: guildRewardsAbi,
        eventName: "ItemAwarded",
        args: { player },
        fromBlock: 0n,
        strict: true,
      });

      // сначала идут последние выдачи, в том числе внутри одного блока
      return awards.sort((first, second) => {
        if (first.blockNumber === second.blockNumber) {
          return second.logIndex - first.logIndex;
        }

        return first.blockNumber < second.blockNumber ? 1 : -1;
      });
    },
  });
}
