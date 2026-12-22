import { useQuery } from "@tanstack/react-query";
import { isAddressEqual } from "viem";
import { useAccount, usePublicClient, useWatchContractEvent } from "wagmi";
import { hardhat } from "wagmi/chains";
import { contractAddresses, guildRewardsAbi } from "../config/contracts";
import { useItemMetadata } from "./useOwnedItems";

// Какой предмет выпал за квест: событие GuildRewards.ItemAwarded
// (player, itemId, questId) по id квеста + метаданные предмета.
// isMine - предмет выдан подключённому кошельку: только автор квеста
// видит кнопку «Открыть предмет»

export function useAwardedItem(questId: bigint) {
  const { address, chainId } = useAccount();
  const client = usePublicClient({ chainId });
  const guildRewards =
    chainId === hardhat.id
      ? contractAddresses[chainId].guildRewards
      : undefined;

  const awardQuery = useQuery({
    queryKey: ["awarded-item", chainId, guildRewards, questId.toString()],
    enabled: Boolean(client && guildRewards),
    queryFn: async () => {
      if (!client || !guildRewards) return null;
      const logs = await client.getContractEvents({
        address: guildRewards,
        abi: guildRewardsAbi,
        eventName: "ItemAwarded",
        args: { questId },
        fromBlock: 0n,
        strict: true,
      });
      const last = logs.at(-1);
      return last
        ? { player: last.args.player, itemId: Number(last.args.itemId) }
        : null;
    },
  });

  // квест закрылся, пока страница открыта - событие придёт сюда
  useWatchContractEvent({
    address: guildRewards,
    abi: guildRewardsAbi,
    chainId,
    eventName: "ItemAwarded",
    args: { questId },
    enabled: Boolean(guildRewards) && !awardQuery.data,
    onLogs: () => {
      void awardQuery.refetch();
    },
  });

  const { data: items } = useItemMetadata();
  const award = awardQuery.data;
  const item = award ? items?.find(({ id }) => id === award.itemId) : undefined;
  const isMine = Boolean(
    award && address && isAddressEqual(award.player, address),
  );

  return { item, isMine };
}