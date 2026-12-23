import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BaseError, UserRejectedRequestError, type Hash } from "viem";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { hardhat, sepolia } from "wagmi/chains";
import { readContractQueryKey } from "wagmi/query";
import {
  contractAddresses,
  goldTokenAbi,
  guildRewardsAbi,
  questManagerAbi,
} from "../config/contracts";
import { questStatuses } from "../types/quest";
import type { QuestWithVotingDeadline } from "./useQuests";
import { getContractErrorMessage } from "../utils/contractErrors";

// проверка нужна интерфейсу для показа кнопки, решение о завершении принимает контракт
export function canFinalizeQuest(
  { quest, votingDeadline }: QuestWithVotingDeadline,
  now: bigint,
) {
  // активный квест без пруфа можно завершить после дедлайна подачи
  if (quest.status === questStatuses.Active) {
    return !quest.proofURI && now >= quest.deadline;
  }

  // квест с пруфом можно завершить вручную после окончания голосования
  if (quest.status !== questStatuses.ProofSubmitted || now < votingDeadline) {
    return false;
  }

  // если большинство уже достигнуто, квест завершается при подсчете решающего голоса
  const majority = BigInt(Math.floor(quest.judges.length / 2) + 1);

  return quest.votesFor < majority && quest.votesAgainst < majority;
}

// результат позволяет различить подтвержденное завершение, отмену и ожидание квитанции
type FinalizeQuestResult =
  | { status: "finalized" }
  | { status: "cancelled" }
  | { status: "unconfirmed"; hash: Hash };

export function useFinalizeQuest() {
  const { address, chainId } = useAccount();

  // кошелек отправляет транзакцию, клиент той же сети проверяет результат в блоке
  const client = usePublicClient({ chainId });
  const { writeContractAsync } = useWriteContract();
  const queryClient = useQueryClient();

  // экран показывает разные сообщения при ожидании подписи и подтверждения блока
  const [phase, setPhase] = useState<"wallet" | "block" | null>(null);

  // все адреса берутся из одного деплоя для выбранной сети
  const deployment =
    chainId === hardhat.id || chainId === sepolia.id
      ? contractAddresses[chainId]
      : undefined;
  const questManager = deployment?.questManager;
  const goldToken = deployment?.goldToken;
  const guildRewards = deployment?.guildRewards;

  const mutation = useMutation({
    mutationFn: async (questId: bigint): Promise<FinalizeQuestResult> => {
      if (!address || chainId === undefined || !client || !questManager) {
        throw new Error("QuestManager недоступен в выбранной сети.");
      }

      try {
        // контракт принимает только id и сам проверяет статус, срок и голоса квеста
        setPhase("wallet");
        const hash = await writeContractAsync({
          account: address,
          chainId,
          address: questManager,
          abi: questManagerAbi,
          functionName: "finalizeQuest",
          args: [questId],
        });

        // после получения хеша ожидается квитанция, чтобы узнать итог транзакции
        setPhase("block");
        const replacement = { cancelled: false, replaced: false };

        // ускорение оставляет исходное действие, а отмена и замена требуют отдельной обработки
        // если ожидание завершилось ошибкой, квитанция дополнительно запрашивается по хешу
        const receipt = await client
          .waitForTransactionReceipt({
            hash,
            onReplaced: ({ reason }) => {
              replacement.cancelled = reason === "cancelled";
              replacement.replaced = reason === "replaced";
            },
          })
          .catch(() =>
            client.getTransactionReceipt({ hash }).catch(() => undefined),
          );

        if (replacement.cancelled) {
          return { status: "cancelled" };
        }

        if (replacement.replaced) {
          throw new Error(
            "Транзакция была заменена другим действием в кошельке.",
          );
        }

        // при неизвестном результате экран показывает хеш и блокирует повторную отправку
        if (!receipt) {
          return { status: "unconfirmed", hash };
        }

        // транзакция в блоке может завершиться откатом, поэтому проверяется статус квитанции
        if (receipt.status !== "success") {
          throw new Error("Контракт не завершил квест.");
        }

        // статус и результат закрытия перечитываются из сети для всех участников
        const refreshQueries = [
          queryClient.invalidateQueries({ queryKey: ["quests", chainId] }),
          queryClient.invalidateQueries({
            queryKey: ["quest-progress-result", chainId, questManager],
          }),
        ];

        // завершение может вернуть ставку автору, поэтому обновляются балансы GOLD
        if (goldToken) {
          refreshQueries.push(
            queryClient.invalidateQueries({
              queryKey: readContractQueryKey({
                address: goldToken,
                abi: goldTokenAbi,
                chainId,
                functionName: "balanceOf",
              }),
            }),
          );
        }

        // контракт может изменить характеристики автора или пропустивших голос судей
        if (guildRewards) {
          refreshQueries.push(
            queryClient.invalidateQueries({
              queryKey: readContractQueryKey({
                address: guildRewards,
                abi: guildRewardsAbi,
                chainId,
                functionName: "getStats",
              }),
            }),
          );
        }

        await Promise.all(refreshQueries);

        return { status: "finalized" };
      } catch (error) {
        // отказ кошелька может быть вложен в общую ошибку вызова контракта
        const wasRejected =
          error instanceof UserRejectedRequestError ||
          (error instanceof BaseError &&
            error.walk(
              (cause) => cause instanceof UserRejectedRequestError,
            ) instanceof UserRejectedRequestError);

        if (wasRejected) {
          return { status: "cancelled" };
        }

        throw new Error(
          getContractErrorMessage(error, "Не удалось завершить квест."),
          { cause: error },
        );
      } finally {
        // подсказка ожидания убирается после любого результата
        setPhase(null);
      }
    },
  });

  return { ...mutation, phase };
}
