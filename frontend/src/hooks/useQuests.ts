import { useQuery } from "@tanstack/react-query";
import { isAddressEqual, parseUnits, type Address } from "viem";
import { useAccount } from "wagmi";
import {
  questCategories,
  questStatuses,
  type QuestEntry,
} from "../types/quest";

type QuestRole = "player" | "judge";

export type QuestWithVotingDeadline = QuestEntry & {
  votingDeadline: bigint;
};

// из этого списка выбираются другой игрок и судьи
const demoAddresses: readonly Address[] = [
  "0x1111111111111111111111111111111111111111",
  "0x2222222222222222222222222222222222222222",
  "0x3333333333333333333333333333333333333333",
  "0x4444444444444444444444444444444444444444",
  "0x5555555555555555555555555555555555555555",
];

// время хранится в секундах, как в контракте
const now = BigInt(Math.floor(Date.now() / 1000));
const day = 86_400n;
const hour = 3_600n;

// срок голосования рассчитывается от дедлайна подачи пруфа
const votingPeriod = 2n * day;

function getMockQuests(address: Address): QuestEntry[] {
  // адрес подключенного игрока исключается из списка судей своего квеста
  const [otherPlayer, firstJudge, secondJudge, thirdJudge] =
    demoAddresses.filter((candidate) => !isAddressEqual(candidate, address));

  const judges = [firstJudge, secondJudge, thirdJudge];

  // для готовых тестовых пруфов время задано за час до дедлайна
  return [
    // активный квест ждет пруф
    {
      id: 1n,
      createdAt: now - day,
      quest: {
        player: address,
        description: "Пройти 8 000 шагов за день",
        stake: parseUnits("10", 18),
        deadline: now + day,
        judges,
        proofURI: "",
        votesFor: 0n,
        votesAgainst: 0n,
        status: questStatuses.Active,
        category: questCategories.Sport,
      },
    },
    // квест выполнен после двух голосов за из трех
    {
      id: 2n,
      createdAt: now - 4n * day,
      proofSubmittedAt: now - 2n * day - hour,
      judgeVotes: {
        [firstJudge]: "for",
        [secondJudge]: "for",
      },
      quest: {
        player: address,
        description: "Прочитать 20 страниц книги",
        stake: parseUnits("10", 18),
        deadline: now - 2n * day,
        judges,
        proofURI: "https://example.com/proofs/reading",
        votesFor: 2n,
        votesAgainst: 0n,
        status: questStatuses.Completed,
        category: questCategories.Study,
      },
    },
    // квест уже признан проваленным после дедлайна без пруфа
    {
      id: 3n,
      createdAt: now - 3n * day,
      quest: {
        player: address,
        description: "Сделать зарядку утром",
        stake: parseUnits("12", 18),
        deadline: now - day,
        judges,
        proofURI: "",
        votesFor: 0n,
        votesAgainst: 0n,
        status: questStatuses.Failed,
        category: questCategories.Routine,
      },
    },
    // подключенный кошелек назначен судьей, голосование еще открыто
    {
      id: 4n,
      createdAt: now - 3n * day,
      proofSubmittedAt: now - day - hour,
      judgeVotes: {
        [firstJudge]: "for",
      },
      quest: {
        player: otherPlayer,
        description: "Выполнить тренировку на 30 минут",
        stake: parseUnits("15", 18),
        deadline: now - day,
        judges: [address, firstJudge, secondJudge],
        proofURI: "https://example.com/proofs/workout",
        votesFor: 1n,
        votesAgainst: 0n,
        status: questStatuses.ProofSubmitted,
        category: questCategories.Sport,
      },
    },
    // срок подачи прошел, пруф отсутствует, квест еще не завершен
    {
      id: 5n,
      createdAt: now - 3n * day,
      quest: {
        player: address,
        description: "Закончить план тренировки",
        stake: parseUnits("10", 18),
        deadline: now - day,
        judges,
        proofURI: "",
        votesFor: 0n,
        votesAgainst: 0n,
        status: questStatuses.Active,
        category: questCategories.Sport,
      },
    },
    // у чужого квеста голосование закончилось без большинства
    {
      id: 6n,
      createdAt: now - 5n * day,
      proofSubmittedAt: now - 3n * day - hour,
      judgeVotes: {
        [firstJudge]: "for",
        [secondJudge]: "against",
      },
      quest: {
        player: otherPlayer,
        description: "Подготовить заметки по прочитанному",
        stake: parseUnits("10", 18),
        deadline: now - 3n * day,
        judges: [firstJudge, secondJudge, address],
        proofURI: "https://example.com/proofs/notes",
        votesFor: 1n,
        votesAgainst: 1n,
        status: questStatuses.ProofSubmitted,
        category: questCategories.Study,
      },
    },
  ];
}

// для чтения и обновления квестов используется один ключ кеша
export function getQuestsQueryKey(
  chainId: number | undefined,
  address: Address | undefined,
) {
  return ["quests", chainId, address] as const;
}

function useQuestQuery<T>(
  select: (quests: QuestWithVotingDeadline[], address?: Address) => T,
) {
  const { address, chainId } = useAccount();

  return useQuery({
    // списки и страница квеста используют общий кеш для кошелька и сети
    queryKey: getQuestsQueryKey(chainId, address),

    // тестовые изменения сохраняются при переходе между экранами
    staleTime: Infinity,

    // тестовые квесты загружаются после подключения кошелька
    enabled: Boolean(address),
    queryFn: () =>
      address
        ? getMockQuests(address).map((entry) => ({
            ...entry,
            votingDeadline: entry.quest.deadline + votingPeriod,
          }))
        : [],

    // для каждого экрана выбираются нужные данные из общего списка
    select: (quests) => select(quests, address),
  });
}

export function useQuests(role: QuestRole) {
  return useQuestQuery((quests, address) => {
    if (!address) return [];

    // на доске видны свои квесты, в судействе - назначенные
    return quests.filter(({ quest }) =>
      role === "player"
        ? isAddressEqual(quest.player, address)
        : quest.judges.some((judge) => isAddressEqual(judge, address)),
    );
  });
}

export function useQuest(id: bigint) {
  // отдельный квест выбирается по id из адресной строки
  return useQuestQuery((quests) => quests.find((entry) => entry.id === id));
}
