import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BaseError, UserRejectedRequestError, type Hash } from "viem";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { hardhat, sepolia } from "wagmi/chains";
import { readContractQueryKey } from "wagmi/query";
import {
  contractAddresses,
  guildRewardsAbi,
  questManagerAbi,
} from "../config/contracts";
import { getContractErrorMessage } from "../utils/contractErrors";

// контракт принимает id квеста и одну строку со ссылкой на доказательство
type SubmitProofInput = {
  questId: bigint;
  proofURI: string;
};

// submitted возвращается после успешной квитанции, cancelled - после отказа в кошельке
// unconfirmed означает, что транзакция отправлена, но ее результат еще не получен
type SubmitProofResult =
  | { status: "submitted" }
  | { status: "cancelled" }
  | { status: "unconfirmed"; hash: Hash };

export function useSubmitProof() {
  const { address, chainId } = useAccount();

  // кошелек отправляет транзакцию, клиент той же сети читает ее квитанцию
  const client = usePublicClient({ chainId });
  const { writeContractAsync } = useWriteContract();
  const queryClient = useQueryClient();

  // форма показывает разные подсказки при ожидании кошелька и ожидании блока
  const [phase, setPhase] = useState<"wallet" | "block" | null>(null);

  // адреса контрактов берутся из деплоя сети, выбранной в кошельке
  const deployment =
    chainId === hardhat.id || chainId === sepolia.id
      ? contractAddresses[chainId]
      : undefined;
  const questManager = deployment?.questManager;
  const guildRewards = deployment?.guildRewards;

  const mutation = useMutation({
    mutationFn: async ({
      questId,
      proofURI,
    }: SubmitProofInput): Promise<SubmitProofResult> => {
      // без кошелька, клиента сети или адреса контракта отправку начать нельзя
      if (!address || chainId === undefined || !client || !questManager) {
        throw new Error("QuestManager недоступен в выбранной сети.");
      }

      // пробелы по краям удаляются перед отправкой, чтобы не передать пустую ссылку
      const proofLink = proofURI.trim();
      if (!proofLink) {
        throw new Error("Введи ссылку на доказательство.");
      }

      try {
        // запрос открывается для исходного аккаунта и выбранной сети
        // контракт сам проверяет автора квеста, его статус и срок подачи пруфа
        setPhase("wallet");
        const hash = await writeContractAsync({
          account: address,
          chainId,
          address: questManager,
          abi: questManagerAbi,
          functionName: "submitProof",
          args: [questId, proofLink],
        });

        // кошелек вернул хеш отправленной транзакции, теперь нужен ее результат в блоке
        setPhase("block");
        const replacement = { cancelled: false, replaced: false };

        // ускорение оставляет исходное действие, а отмена или замена могут изменить результат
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

        // без квитанции результат неизвестен, поэтому хеш возвращается в форму
        // форма показывает этот хеш и блокирует повторную отправку
        if (!receipt) {
          return { status: "unconfirmed", hash };
        }

        // попадание в блок еще не означает успех, поскольку контракт мог откатить вызов
        if (receipt.status !== "success") {
          throw new Error("Контракт не принял доказательство.");
        }

        // перечитываются списки в текущей сети, чтобы автор и судьи увидели новый статус
        // пруф и статус берутся из контракта после блока, без записи тестовых значений в кеш
        const refreshQueries = [
          queryClient.invalidateQueries({ queryKey: ["quests", chainId] }),
        ];

        if (guildRewards) {
          // запрос профиля также помечается для обновления после подтверждения транзакции
          refreshQueries.push(
            queryClient.invalidateQueries({
              queryKey: readContractQueryKey({
                address: guildRewards,
                abi: guildRewardsAbi,
                chainId,
                functionName: "getStats",
                args: [address],
              }),
            }),
          );
        }

        await Promise.all(refreshQueries);

        // интерфейс показывает успех после подтверждения блока и обновления данных
        return { status: "submitted" };
      } catch (error) {
        // отказ пользователя может прийти напрямую или внутри общей ошибки вызова
        const wasRejected =
          error instanceof UserRejectedRequestError ||
          (error instanceof BaseError &&
            error.walk(
              (cause) => cause instanceof UserRejectedRequestError,
            ) instanceof UserRejectedRequestError);

        // отказ возвращается отдельным результатом для сообщения "Отменено"
        if (wasRejected) {
          return { status: "cancelled" };
        }

        // в форму передается понятное сообщение, исходная ошибка сохраняется в cause
        throw new Error(
          getContractErrorMessage(error, "Не удалось отправить пруф."),
          { cause: error },
        );
      } finally {
        // подсказка ожидания убирается при любом исходе отправки
        setPhase(null);
      }
    },
  });

  // mutation дает форме результат и ошибку, phase уточняет текущий этап ожидания
  return { ...mutation, phase };
}
