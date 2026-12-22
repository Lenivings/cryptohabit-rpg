import { useQuery } from "@tanstack/react-query";
import { isAddressEqual, parseEventLogs } from "viem";
import { useAccount, usePublicClient, useWatchContractEvent } from "wagmi";
import { hardhat } from "wagmi/chains";
import {
  contractAddresses,
  guildRewardsAbi,
  questManagerAbi,
  goldTokenAbi,
} from "../config/contracts";
import { questStatuses } from "../types/quest";
import type { QuestWithVotingDeadline } from "./useQuests";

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

      // награда выбирается по id квеста и адресу его автора
      const itemAwarded = parseEventLogs({
        abi: guildRewardsAbi,
        eventName: "ItemAwarded",
        logs: statsLogs,
      }).find(
        ({ args }) =>
          args.questId === questId &&
          isAddressEqual(args.player, resolution.args.player),
      );

      // для экрана результата сохраняются значения до и после закрытия
      return {
        quest,
        successful: resolution.args.successful,
        stats: statsChanged.args,
        awardedItemId: itemAwarded?.args.itemId,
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

export function useProfileQuestHistory(
  quests: QuestWithVotingDeadline[] | undefined,
) {
  const { address: player, chainId } = useAccount();
  const client = usePublicClient({ chainId });
  const deployment =
    chainId === hardhat.id ? contractAddresses[chainId] : undefined;
  const questManagerAddress = deployment?.questManager;
  const guildRewardsAddress = deployment?.guildRewards;
  const goldTokenAddress = deployment?.goldToken;

  // активные квесты и открытые голосования в историю не входят
  const closedQuests = (quests ?? []).filter(
    ({ quest }) =>
      quest.status === questStatuses.Completed ||
      quest.status === questStatuses.Failed ||
      quest.status === questStatuses.Expired,
  );

  return useQuery({
    // история привязана к кошельку, деплою и текущему списку закрытых квестов
    queryKey: [
      "profile-quest-history",
      chainId,
      questManagerAddress,
      player,
      closedQuests.map(({ id }) => id.toString()),
    ],
    enabled: Boolean(
      client &&
      player &&
      questManagerAddress &&
      guildRewardsAddress &&
      goldTokenAddress &&
      quests !== undefined,
    ),

    queryFn: async () => {
      if (
        !client ||
        !player ||
        !questManagerAddress ||
        !guildRewardsAddress ||
        !goldTokenAddress
      ) {
        throw new Error("История квестов недоступна в выбранной сети.");
      }

      if (closedQuests.length === 0) return [];

      const questsById = new Map(
        closedQuests.map(({ id, quest }) => [id, quest] as const),
      );
      const expiredIds = closedQuests
        .filter(({ quest }) => quest.status === questStatuses.Expired)
        .map(({ id }) => id);

      const eventOptions = {
        address: questManagerAddress,
        abi: questManagerAbi,
        fromBlock: 0n,
        strict: true,
      } as const;

      // успех и провал ищутся по адресу автора, ничья - по id его квестов
      const [resolved, expired] = await Promise.all([
        client.getContractEvents({
          ...eventOptions,
          eventName: "QuestResolved",
          args: { player },
        }),
        expiredIds.length > 0
          ? client.getContractEvents({
              ...eventOptions,
              eventName: "QuestExpired",
              args: { questId: expiredIds },
            })
          : [],
      ]);

      // последние квесты определяются по порядку закрытия, а не создания
      const recentOutcomes = [...resolved, ...expired]
        .filter(({ args }) => questsById.has(args.questId))
        .sort((first, second) => {
          if (first.blockNumber === second.blockNumber) {
            return second.logIndex - first.logIndex;
          }

          return first.blockNumber < second.blockNumber ? 1 : -1;
        })
        .slice(0, 4);

      return Promise.all(
        recentOutcomes.map(async (outcome) => {
          const id = outcome.args.questId;
          const quest = questsById.get(id);

          if (!quest) {
            throw new Error(`Квест ${id} отсутствует в истории игрока.`);
          }

          // при ничьей игрок получает ставку обратно без изменений XP и HP
          if (outcome.eventName === "QuestExpired") {
            return {
              id,
              quest,
              xpChange: 0n,
              hpChange: 0n,
              goldChange: outcome.args.stake,
            };
          }

          const receipt = await client.getTransactionReceipt({
            hash: outcome.transactionHash,
          });

          // если транзакция закрыла несколько квестов, берутся логи текущего итога
          const previousOutcome = parseEventLogs({
            abi: questManagerAbi,
            eventName: ["QuestResolved", "QuestExpired"],
            logs: receipt.logs.filter((log) =>
              isAddressEqual(log.address, questManagerAddress),
            ),
          }).findLast((log) => log.logIndex < outcome.logIndex);

          const resultLogs = receipt.logs.filter(
            (log) =>
              log.logIndex > (previousOutcome?.logIndex ?? -1) &&
              log.logIndex < outcome.logIndex,
          );

          const statsChanged = parseEventLogs({
            abi: guildRewardsAbi,
            eventName: "StatsChanged",
            logs: resultLogs.filter((log) =>
              isAddressEqual(log.address, guildRewardsAddress),
            ),
          }).findLast((log) => isAddressEqual(log.args.player, player));

          // при успехе учитывается фактическая выплата автору в транзакции
          // при провале потерянная ставка уже записана в данных квеста
          const playerPayout = parseEventLogs({
            abi: goldTokenAbi,
            eventName: "Transfer",
            logs: resultLogs.filter((log) =>
              isAddressEqual(log.address, goldTokenAddress),
            ),
          }).find(
            ({ args }) =>
              isAddressEqual(args.from, questManagerAddress) &&
              isAddressEqual(args.to, player),
          );

          return {
            id,
            quest,
            xpChange: statsChanged
              ? statsChanged.args.newXP - statsChanged.args.oldXP
              : undefined,
            hpChange: statsChanged
              ? statsChanged.args.newHP - statsChanged.args.oldHP
              : undefined,
            goldChange: outcome.args.successful
              ? playerPayout?.args.value
              : -quest.stake,
          };
        }),
      );
    },
  });
}
