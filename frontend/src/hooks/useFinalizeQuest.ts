import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAccount } from "wagmi";
import { questStatuses } from "../types/quest";
import { getQuestsQueryKey, type QuestWithVotingDeadline } from "./useQuests";

export function canFinalizeQuest(
  { quest, votingDeadline }: QuestWithVotingDeadline,
  now: bigint,
) {
  // квест без пруфа можно завершить после срока подачи
  if (quest.status === questStatuses.Active) {
    return !quest.proofURI && now >= quest.deadline;
  }

  if (quest.status !== questStatuses.ProofSubmitted || now < votingDeadline) {
    return false;
  }

  // большинство считается от числа назначенных судей
  const majority = BigInt(Math.floor(quest.judges.length / 2) + 1);

  return quest.votesFor < majority && quest.votesAgainst < majority;
}

export function useFinalizeQuest() {
  const { address, chainId } = useAccount();
  const queryClient = useQueryClient();
  const queryKey = getQuestsQueryKey(chainId, address);

  return useMutation({
    mutationFn: async (questId: bigint) => {
      if (!address) {
        throw new Error("Подключи кошелёк.");
      }

      // TODO после деплоя требуется вызов finalizeQuest с ожиданием блока
      await new Promise<void>((resolve) => setTimeout(resolve, 1_000));

      const entries =
        queryClient.getQueryData<QuestWithVotingDeadline[]>(queryKey);
      const entry = entries?.find(({ id }) => id === questId);
      const now = BigInt(Math.floor(Date.now() / 1000));

      // перед обновлением проверяются актуальные статус, срок и голоса
      if (!entry || !canFinalizeQuest(entry, now)) {
        throw new Error("Этот квест сейчас нельзя завершить.");
      }

      // просрочка без пруфа дает провал, а голосование без большинства - ничью
      const nextStatus =
        entry.quest.status === questStatuses.Active
          ? questStatuses.Failed
          : questStatuses.Expired;

      // итоговый статус сохраняется в общем кеше
      queryClient.setQueryData<QuestWithVotingDeadline[]>(queryKey, (quests) =>
        quests?.map((item) =>
          item.id === questId
            ? {
                ...item,
                quest: { ...item.quest, status: nextStatus },
              }
            : item,
        ),
      );
    },
  });
}
