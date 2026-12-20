import { useMutation, useQueryClient } from "@tanstack/react-query";
import { isAddressEqual } from "viem";
import { useAccount } from "wagmi";
import { questStatuses } from "../types/quest";
import { getQuestsQueryKey, type QuestWithVotingDeadline } from "./useQuests";

type SubmitProofInput = {
  questId: bigint;
  proofURI: string;
  proofDescription?: string;
};

export function useSubmitProof() {
  const { address, chainId } = useAccount();
  const queryClient = useQueryClient();
  const queryKey = getQuestsQueryKey(chainId, address);

  return useMutation({
    mutationFn: async ({
      questId,
      proofURI,
      proofDescription,
    }: SubmitProofInput) => {
      if (!address) {
        throw new Error("Подключи кошелёк.");
      }

      const proofLink = proofURI.trim();

      if (!proofLink) {
        throw new Error("Введи ссылку на доказательство.");
      }

      // TODO после деплоя требуется вызов submitProof с ожиданием подтверждения блока
      await new Promise<void>((resolve) => setTimeout(resolve, 1_000));

      // актуальный статус квеста берется из кеша после ожидания блока
      const entries =
        queryClient.getQueryData<QuestWithVotingDeadline[]>(queryKey);
      const entry = entries?.find(({ id }) => id === questId);

      if (!entry || !isAddressEqual(entry.quest.player, address)) {
        throw new Error("Отправить доказательство может только автор квеста.");
      }

      if (entry.quest.status !== questStatuses.Active) {
        throw new Error(
          "Доказательство можно отправить только для активного квеста.",
        );
      }

      // время подтверждения используется для проверки дедлайна и подписи пруфа
      const now = BigInt(Math.floor(Date.now() / 1000));

      if (now >= entry.quest.deadline) {
        throw new Error("Срок подачи доказательства истёк.");
      }

      // новый пруф, время отправки и статус сохраняются в общем кеше квестов
      queryClient.setQueryData<QuestWithVotingDeadline[]>(queryKey, (quests) =>
        quests?.map((item) =>
          item.id === questId
            ? {
                ...item,
                proofSubmittedAt: now,
                // описание сохраняется вместе со ссылкой в тестовом кеше
                proofDescription: proofDescription?.trim() || undefined,
                quest: {
                  ...item.quest,
                  proofURI: proofLink,
                  status: questStatuses.ProofSubmitted,
                },
              }
            : item,
        ),
      );
    },
  });
}
