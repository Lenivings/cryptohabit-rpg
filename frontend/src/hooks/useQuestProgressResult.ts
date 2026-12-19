import { useQuery } from "@tanstack/react-query";
import { isAddressEqual, parseEventLogs } from "viem";
import { useAccount, usePublicClient, useWatchContractEvent } from "wagmi";
import { hardhat } from "wagmi/chains";
import {
  contractAddresses,
  guildRewardsAbi,
  questManagerAbi,
} from "../config/contracts";

export function useQuestProgressResult(questId: bigint) {
  const { chainId } = useAccount();
  const client = usePublicClient({ chainId });

  // для локальной проверки используются адреса контрактов Hardhat
  const deployment =
    chainId === hardhat.id ? contractAddresses[chainId] : undefined;
  const questManagerAddress = deployment?.questManager;
  const guildRewardsAddress = deployment?.guildRewards;
  const canRead = Boolean(client && questManagerAddress && guildRewardsAddress);

  const resultQuery = useQuery({
    // результаты разных квестов и деплоев хранятся отдельно
    queryKey: [
      "quest-progress-result",
      chainId,
      questManagerAddress,
      guildRewardsAddress,
      questId.toString(),
    ],
    enabled: canRead,
    queryFn: async () => {
      if (!client || !questManagerAddress || !guildRewardsAddress) return null;

      // событие закрытия находится по id квеста
      const resolutions = await client.getContractEvents({
        address: questManagerAddress,
        abi: questManagerAbi,
        eventName: "QuestResolved",
        args: { questId },
        fromBlock: 0n,
        strict: true,
      });
      const resolution = resolutions.at(-1);
      if (!resolution) return null;

      // данные квеста читаются вместе с логами транзакции закрытия
      const [quest, receipt] = await Promise.all([
        client.readContract({
          address: questManagerAddress,
          abi: questManagerAbi,
          functionName: "getQuest",
          args: [questId],
        }),
        client.getTransactionReceipt({ hash: resolution.transactionHash }),
      ]);

      // характеристики меняются перед событием QuestResolved
      const statsLogs = receipt.logs.filter(
        (log) =>
          log.logIndex < resolution.logIndex &&
          isAddressEqual(log.address, guildRewardsAddress),
      );

      // из логов берется последнее изменение характеристик владельца квеста
      const statsChanged = parseEventLogs({
        abi: guildRewardsAbi,
        eventName: "StatsChanged",
        logs: statsLogs,
      }).findLast((log) =>
        isAddressEqual(log.args.player, resolution.args.player),
      );

      if (!statsChanged) return null;

      // для экрана результата сохраняются значения до и после закрытия
      return {
        quest,
        successful: resolution.args.successful,
        stats: statsChanged.args,
      };
    },
  });

  // открытая страница перечитывает результат после закрытия этого квеста
  useWatchContractEvent({
    address: questManagerAddress,
    abi: questManagerAbi,
    chainId,
    eventName: "QuestResolved",
    args: { questId },
    enabled: canRead && !resultQuery.data,
    onLogs: () => {
      void resultQuery.refetch();
    },
  });

  return resultQuery;
}
