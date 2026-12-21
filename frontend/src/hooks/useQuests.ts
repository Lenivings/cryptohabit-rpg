import { useQuery } from "@tanstack/react-query";
import { isAddressEqual, parseUnits, type Address } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { hardhat, sepolia } from "wagmi/chains";
import { contractAddresses, questManagerAbi } from "../config/contracts";
import {
  questCategories,
  questStatuses,
  type QuestEntry,
} from "../types/quest";

type QuestRole = "player" | "judge";

// к данным квеста добавляется отдельный срок окончания голосования
export type QuestWithVotingDeadline = QuestEntry & {
  votingDeadline: bigint;
};

// из тестовых адресов выбираются другой игрок и судьи
const demoAddresses: readonly Address[] = [
  "0x1111111111111111111111111111111111111111",
  "0x2222222222222222222222222222222222222222",
  "0x3333333333333333333333333333333333333333",
  "0x4444444444444444444444444444444444444444",
  "0x5555555555555555555555555555555555555555",
];

// время в тестовых квестах хранится в секундах, как и в контракте
const now = BigInt(Math.floor(Date.now() / 1000));
const day = 86_400n;
const hour = 3_600n;

// тестовый срок голосования отсчитывается от дедлайна подачи пруфа
const votingPeriod = 2n * day;

function getMockQuests(address: Address): QuestEntry[] {
  // из тестовых адресов выбираются другой игрок и судьи
  // подключенный кошелек исключается из судей собственных квестов
  const [otherPlayer, firstJudge, secondJudge, thirdJudge] =
    demoAddresses.filter((candidate) => !isAddressEqual(candidate, address));

  const judges = [firstJudge, secondJudge, thirdJudge];

  return [
    // 1 - активный квест, срок подачи пруфа еще не прошел
    {
      id: 1n,
      createdAt: now - day,
      quest: {
        player: address,
        description: "Пройти 8 000 шагов за день",
        stake: parseUnits("30", 18),
        deadline: now + day,
        judges,
        proofURI: "",
        votesFor: 0n,
        votesAgainst: 0n,
        status: questStatuses.Active,
        category: questCategories.Sport,
      },
    },

    // 2 - дедлайн подачи пруфа прошел, квест еще можно завершить
    {
      id: 2n,
      createdAt: now - 3n * day,
      quest: {
        player: address,
        description: "Закончить план тренировки",
        stake: parseUnits("50", 18),
        deadline: now - day,
        judges,
        proofURI: "",
        votesFor: 0n,
        votesAgainst: 0n,
        status: questStatuses.Active,
        category: questCategories.Sport,
      },
    },

    // 3 - голосование открыто, подключенный кошелек назначен судьей
    // один голос за уже есть, поэтому можно проверить решающий голос
    {
      id: 3n,
      createdAt: now - 3n * day,
      proofSubmittedAt: now - day - hour,
      judgeVotes: {
        [firstJudge]: "for",
      },
      quest: {
        player: otherPlayer,
        description: "Выполнить тренировку на 30 минут",
        stake: parseUnits("120", 18),
        deadline: now - day,
        judges: [address, firstJudge, secondJudge],
        proofURI: "https://example.com/proofs/workout",
        votesFor: 1n,
        votesAgainst: 0n,
        status: questStatuses.ProofSubmitted,
        category: questCategories.Sport,
      },
    },

    // 4 - срок голосования прошел без большинства, квест еще не закрыт
    {
      id: 4n,
      createdAt: now - 5n * day,
      proofSubmittedAt: now - 3n * day - hour,
      proofDescription:
        "Выделила главные идеи и записала выводы по прочитанному.",
      judgeVotes: {
        [firstJudge]: "for",
      },
      quest: {
        player: otherPlayer,
        description: "Подготовить заметки по прочитанному",
        stake: parseUnits("40", 18),
        deadline: now - 3n * day,
        judges: [address, firstJudge, secondJudge],
        proofURI: "https://example.com/proofs/notes",
        votesFor: 1n,
        votesAgainst: 0n,
        status: questStatuses.ProofSubmitted,
        category: questCategories.Study,
      },
    },

    // 5 - квест выполнен после двух голосов за из трех
    {
      id: 5n,
      createdAt: now - 4n * day,
      proofSubmittedAt: now - 2n * day - hour,
      proofDescription: "Прочитала 20 страниц и записала главные мысли главы.",
      judgeVotes: {
        [firstJudge]: "for",
        [secondJudge]: "for",
      },
      quest: {
        player: address,
        description: "Прочитать 20 страниц книги",
        stake: parseUnits("60", 18),
        deadline: now - 2n * day,
        judges,
        proofURI: "https://example.com/proofs/reading",
        votesFor: 2n,
        votesAgainst: 0n,
        status: questStatuses.Completed,
        category: questCategories.Study,
      },
    },

    // 6 - пруф отправлен, квест провален по решению большинства
    {
      id: 6n,
      createdAt: now - 4n * day,
      proofSubmittedAt: now - 2n * day - hour,
      proofDescription:
        "Сделала зарядку утром и записала упражнения в дневник.",
      judgeVotes: {
        [firstJudge]: "against",
        [secondJudge]: "against",
      },
      quest: {
        player: address,
        description: "Сделать зарядку утром",
        stake: parseUnits("75", 18),
        deadline: now - 2n * day,
        judges,
        proofURI: "https://example.com/proofs/morning-routine",
        votesFor: 0n,
        votesAgainst: 2n,
        status: questStatuses.Failed,
        category: questCategories.Routine,
      },
    },

    // 7 - квест закрыт после истечения срока голосования без большинства
    // один судья за, один против, третий не успел проголосовать
    {
      id: 7n,
      createdAt: now - 5n * day,
      proofSubmittedAt: now - 3n * day - hour,
      proofDescription:
        "Подготовила план учебного проекта и собрала материалы.",
      judgeVotes: {
        [firstJudge]: "for",
        [secondJudge]: "against",
      },
      quest: {
        player: address,
        description: "Закончить учебный проект",
        stake: parseUnits("35", 18),
        deadline: now - 3n * day,
        judges,
        proofURI: "https://example.com/proofs/study-project",
        votesFor: 1n,
        votesAgainst: 1n,
        status: questStatuses.Expired,
        category: questCategories.Study,
      },
    },
  ];
}

// чтение и обновление квестов используют один ключ кеша для сети и кошелька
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
    // доска, судейство и страница квеста читают один набор данных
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

    // каждый экран выбирает нужные квесты из общего набора
    select: (quests) => select(quests, address),
  });
}

export function useQuests(role: QuestRole) {
  return useQuestQuery((quests, address) => {
    if (!address) return [];

    // на доске видны свои квесты, в судействе - квесты с этим адресом в списке судей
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

export function useQuestRewardAmounts(stake?: bigint) {
  const { chainId } = useAccount();

  // адрес QuestManager выбирается по сети подключенного кошелька
  const address =
    chainId === hardhat.id || chainId === sepolia.id
      ? contractAddresses[chainId].questManager
      : undefined;

  // постоянные правила выплат читаются из контракта и сохраняются в кеше
  const options = {
    address,
    abi: questManagerAbi,
    chainId,
    query: { enabled: Boolean(address), staleTime: Infinity },
  };

  const { data: bonusPercent } = useReadContract({
    ...options,
    functionName: "PLAYER_BONUS_PERCENT",
  });

  const { data: judgePercent } = useReadContract({
    ...options,
    functionName: "JUDGE_REWARD_PERCENT",
  });

  const { data: minJudgeReward } = useReadContract({
    ...options,
    functionName: "MIN_JUDGE_REWARD",
  });

  // при успехе возвращается ставка целиком и добавляется бонус
  // расчет ведется в минимальных единицах GOLD без перевода в Number
  const successReturn =
    stake !== undefined && bonusPercent !== undefined
      ? stake + (stake * bonusPercent) / 100n
      : undefined;

  let judgeReward: bigint | undefined;

  if (
    stake !== undefined &&
    judgePercent !== undefined &&
    minJudgeReward !== undefined
  ) {
    // минимум применяется и к тестовым ставкам ниже порога контракта
    const amount = (stake * judgePercent) / 100n;
    judgeReward = amount < minJudgeReward ? minJudgeReward : amount;
  }

  return { successReturn, judgeReward };
}
