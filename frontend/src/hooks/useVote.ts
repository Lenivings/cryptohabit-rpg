import { useMutation, useQueryClient } from "@tanstack/react-query";
import { isAddressEqual } from "viem";
import { useAccount } from "wagmi";
import { questStatuses, type QuestStatus } from "../types/quest";
import { getQuestsQueryKey, type QuestWithVotingDeadline } from "./useQuests";

// support определяет сторону голоса: true - за, false - против
type VoteInput = {
  questId: bigint;
  support: boolean;
};

export function useVote() {
  const { address, chainId } = useAccount();
  const queryClient = useQueryClient();

  // кеш квестов относится к текущей сети и подключенному кошельку
  const queryKey = getQuestsQueryKey(chainId, address);

  return useMutation({
    mutationFn: async ({ questId, support }: VoteInput) => {
      if (!address) {
        throw new Error("Подключи кошелек.");
      }

      // задержка имитирует ожидание блока до подключения контракта в #73
      await new Promise<void>((resolve) => setTimeout(resolve, 1_000));

      queryClient.setQueryData<QuestWithVotingDeadline[]>(
        queryKey,
        (quests) => {
          // после ожидания квест берется из актуального кеша
          const entry = quests?.find(({ id }) => id === questId);

          if (!quests || !entry) {
            throw new Error("Квест не найден.");
          }

          const { quest, judgeVotes } = entry;

          // голос принимается только от судьи из списка квеста
          if (!quest.judges.some((judge) => isAddressEqual(judge, address))) {
            throw new Error("Голосовать может только назначенный судья.");
          }

          // повторный голос определяется по адресу без учета регистра
          const judgeAddress = address.toLowerCase();
          const hasVoted = Object.keys(judgeVotes ?? {}).some(
            (voter) => voter.toLowerCase() === judgeAddress,
          );

          if (hasVoted) {
            throw new Error("Голос уже учтен.");
          }

          // голосование доступно только после отправки пруфа
          if (quest.status !== questStatuses.ProofSubmitted) {
            throw new Error("Голосование по этому квесту недоступно.");
          }

          // срок проверяется после ожидания, поскольку за это время он мог истечь
          const now = BigInt(Math.floor(Date.now() / 1000));

          if (now >= entry.votingDeadline) {
            throw new Error("Срок голосования истек.");
          }

          // увеличивается счетчик той стороны, за которую подан голос
          const votesFor = quest.votesFor + (support ? 1n : 0n);
          const votesAgainst = quest.votesAgainst + (support ? 0n : 1n);

          // для большинства нужно больше половины голосов всех назначенных судей
          const majority = BigInt(Math.floor(quest.judges.length / 2) + 1);

          // статус меняется, если одна из сторон набрала большинство
          let status: QuestStatus = quest.status;

          if (votesFor >= majority) {
            status = questStatuses.Completed;
          } else if (votesAgainst >= majority) {
            status = questStatuses.Failed;
          }

          // голос судьи, счетчики и статус сохраняются вместе в общем кеше
          return quests.map((item) =>
            item.id === questId
              ? {
                  ...item,
                  judgeVotes: {
                    ...judgeVotes,
                    [address]: support ? "for" : "against",
                  },
                  quest: {
                    ...item.quest,
                    votesFor,
                    votesAgainst,
                    status,
                  },
                }
              : item,
          );
        },
      );
    },
  });
}
