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
import { getContractErrorMessage } from "../utils/contractErrors";

// контракт принимает id квеста и сторону голоса: true - за, false - против
type VoteInput = {
  questId: bigint;
  support: boolean;
};

// интерфейс различает принятый голос, отказ и еще не известный результат
type VoteResult =
  | { status: "accepted" }
  | { status: "cancelled" }
  | { status: "unconfirmed"; hash: Hash };

export function useVote() {
  const { address, chainId } = useAccount();
  const client = usePublicClient({ chainId });
  const { writeContractAsync } = useWriteContract();
  const queryClient = useQueryClient();

  // отдельная фаза нужна, чтобы окно различало ожидание кошелька и ожидание блока
  const [phase, setPhase] = useState<"wallet" | "block" | null>(null);

  const [transactionHash, setTransactionHash] = useState<Hash>();

  const deployment =
    chainId === hardhat.id || chainId === sepolia.id
      ? contractAddresses[chainId]
      : undefined;
  const questManager = deployment?.questManager;
  const goldToken = deployment?.goldToken;
  const guildRewards = deployment?.guildRewards;

  const mutation = useMutation({
    mutationFn: async ({
      questId,
      support,
    }: VoteInput): Promise<VoteResult> => {
      if (!address || chainId === undefined || !client || !questManager) {
        throw new Error("QuestManager недоступен в выбранной сети.");
      }

      try {
        // новая попытка начинается без хеша предыдущего голоса
        setTransactionHash(undefined);

        const request = {
          account: address,
          address: questManager,
          abi: questManagerAbi,
          functionName: "vote",
          args: [questId, support],
        } as const;

        // контракт проверяет голос перед запросом подписи
        await client.simulateContract(request);

        setPhase("wallet");
        const hash = await writeContractAsync({ ...request, chainId });

        // хеш доступен сразу после отправки, пока сеть подтверждает голос
        setTransactionHash(hash);

        // после подписи ожидается квитанция, которая подтверждает запись голоса в блоке
        setPhase("block");
        const replacement = { cancelled: false, replaced: false };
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

        // без квитанции голос нельзя считать принятым или отправлять повторно
        if (!receipt) {
          return { status: "unconfirmed", hash };
        }

        if (receipt.status !== "success") {
          throw new Error("Контракт не принял голос.");
        }

        // для подтвержденного голоса используется хеш из квитанции
        setTransactionHash(receipt.transactionHash);

        // после блока перечитываются голоса и статус квеста, выставленный контрактом
        const refreshQueries = [
          queryClient.invalidateQueries({ queryKey: ["quests", chainId] }),
          queryClient.invalidateQueries({
            queryKey: ["quest-progress-result", chainId],
          }),
        ];

        // голос большинства может завершить квест и изменить балансы участников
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

        // если квест завершился, перечитываются характеристики участников этой сети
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

        return { status: "accepted" };
      } catch (error) {
        // отказ кошелька может быть вложен в общую ошибку вызова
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
          getContractErrorMessage(error, "Не удалось отправить голос."),
          { cause: error },
        );
      } finally {
        setPhase(null);
      }
    },
  });

  const transactionUrl =
    chainId === sepolia.id && transactionHash
      ? `${sepolia.blockExplorers.default.url}/tx/${transactionHash}`
      : undefined;

  return { ...mutation, phase, transactionHash, transactionUrl };
}
