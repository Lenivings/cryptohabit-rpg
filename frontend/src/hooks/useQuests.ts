import { useQuery } from "@tanstack/react-query";
import { isAddressEqual, parseUnits, type Address } from "viem";
import { useAccount } from "wagmi";
import {
  questCategories,
  questStatuses,
  type QuestEntry,
} from "../types/quest";

type QuestRole = "player" | "judge";

// запас адресов для другого игрока и трех судей
const demoAddresses: readonly Address[] = [
  "0x1111111111111111111111111111111111111111",
  "0x2222222222222222222222222222222222222222",
  "0x3333333333333333333333333333333333333333",
  "0x4444444444444444444444444444444444444444",
  "0x5555555555555555555555555555555555555555",
];

// время в секундах, как в контракте
const now = BigInt(Math.floor(Date.now() / 1000));
const day = 86_400n;

// голосование заканчивается через двое суток после срока подачи пруфа
const votingPeriod = 2n * day;

function getMockQuests(address: Address): QuestEntry[] {
  // подключенный игрок не может судить собственный квест
  const [otherPlayer, firstJudge, secondJudge, thirdJudge] =
    demoAddresses.filter((candidate) => !isAddressEqual(candidate, address));

  const judges = [firstJudge, secondJudge, thirdJudge];

  return [
    // активный квест ждет пруф
    {
      id: 1n,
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
    // два голоса за из трех завершили квест
    {
      id: 2n,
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
    // квест провален после дедлайна без пруфа
    {
      id: 3n,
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
    // пруф подан вовремя, голосование еще открыто
    {
      id: 4n,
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
  ];
}

export function useQuests(role: QuestRole) {
  const { address, chainId } = useAccount();

  return useQuery({
    // у каждого кошелька и роли свой список квестов для выбранной сети
    queryKey: ["quests", chainId, address, role],
    enabled: Boolean(address),
    queryFn: () => {
      if (!address) return [];

      // на доске видны свои квесты, в судействе - назначенные
      return getMockQuests(address)
        .filter(({ quest }) =>
          role === "player"
            ? isAddressEqual(quest.player, address)
            : quest.judges.some((judge) => isAddressEqual(judge, address)),
        )
        .map((entry) => ({
          ...entry,
          votingDeadline: entry.quest.deadline + votingPeriod,
        }));
    },
  });
}
