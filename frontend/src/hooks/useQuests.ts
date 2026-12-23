import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BaseError,
  ContractFunctionRevertedError,
  isAddressEqual,
  type Address,
} from "viem";
import { useAccount, usePublicClient, useReadContract } from "wagmi";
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

// чтение и обновление квестов используют один ключ кеша для сети и кошелька
export function getQuestsQueryKey(
  chainId: number | undefined,
  address: Address | undefined,
) {
  return ["quests", chainId, address] as const;
}

// эти события меняют данные квестов на доске и в судействе
const questUpdateEvents = new Set([
  "QuestCreated",
  "ProofSubmitted",
  "Voted",
  "QuestResolved",
  "QuestExpired",
]);

const questUpdateEventsAbi = questManagerAbi
  .filter((entry) => entry.type === "event")
  .filter((event) => questUpdateEvents.has(event.name));

export function useWatchQuestEvents() {
  const { address, chainId } = useAccount();
  const client = usePublicClient({ chainId });
  const queryClient = useQueryClient();
  const questManager =
    chainId === hardhat.id || chainId === sepolia.id
      ? contractAddresses[chainId].questManager
      : undefined;

  useEffect(() => {
    if (!address || !client || !questManager) return;

    const queryKey = getQuestsQueryKey(chainId, address);
    let isWatching = true;

    const stopWatching = client.watchBlockNumber({
      emitOnBegin: true,
      emitMissed: false,
      onBlockNumber: async (blockNumber, previousBlockNumber) => {
        // читаем весь диапазон, если между проверками появилось несколько блоков
        const fromBlock =
          previousBlockNumber !== undefined && previousBlockNumber < blockNumber
            ? previousBlockNumber + 1n
            : blockNumber;

        const shouldRefresh = await client
          .getLogs({
            address: questManager,
            events: questUpdateEventsAbi,
            fromBlock,
            toBlock: blockNumber,
          })
          .then((logs) => logs.length > 0)
          // если логи недоступны, перечитываем текущее состояние квестов
          .catch(() => true);

        if (isWatching && shouldRefresh) {
          void queryClient.invalidateQueries({ queryKey });
        }
      },
    });

    return () => {
      isWatching = false;
      stopWatching();
    };
  }, [address, chainId, client, questManager, queryClient]);
}

function useQuestQuery<T>(
  select: (quests: QuestWithVotingDeadline[], address?: Address) => T,
  questId?: bigint,
) {
  const { address, chainId } = useAccount();
  const client = usePublicClient({ chainId });
  const questManager =
    chainId === hardhat.id || chainId === sepolia.id
      ? contractAddresses[chainId].questManager
      : undefined;

  const listQueryKey = getQuestsQueryKey(chainId, address);

  return useQuery({
    // открытый по ссылке квест хранится отдельно от списка кошелька
    queryKey:
      questId === undefined
        ? listQueryKey
        : [...listQueryKey, "detail", questManager, questId.toString()],
    enabled: Boolean(address),
    staleTime: Infinity,

    queryFn: async (): Promise<QuestWithVotingDeadline[]> => {
      if (!address || !client || !questManager) {
        throw new Error("QuestManager недоступен в выбранной сети.");
      }

      // списки, квесты и голоса читаются из состояния одного блока
      const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
      const contract = {
        address: questManager,
        abi: questManagerAbi,
        blockNumber,
      };

      const [questIds, votingPeriod] = await Promise.all([
        questId === undefined
          ? Promise.all([
              client.readContract({
                ...contract,
                functionName: "getQuestsByPlayer",
                args: [address],
              }),
              client.readContract({
                ...contract,
                functionName: "getQuestsByJudge",
                args: [address],
              }),
            ]).then(([playerIds, judgeIds]) => [
              ...new Set([...playerIds, ...judgeIds]),
            ])
          : [questId],
        client.readContract({
          ...contract,
          functionName: "VOTING_PERIOD",
        }),
      ]);

      return Promise.all(
        questIds.map(async (id): Promise<QuestWithVotingDeadline> => {
          const result = await client.readContract({
            ...contract,
            functionName: "getQuest",
            args: [id],
          });

          // значения enum проверяются перед передачей квеста в интерфейс
          const status = Object.values(questStatuses).find(
            (value) => value === result.status,
          );
          const category = Object.values(questCategories).find(
            (value) => value === result.category,
          );

          if (status === undefined || category === undefined) {
            throw new Error(`Квест ${id} имеет неизвестный статус или сферу.`);
          }

          const judgeVotes: NonNullable<QuestEntry["judgeVotes"]> = {};

          if (result.votesFor + result.votesAgainst > 0n) {
            await Promise.all(
              result.judges.map(async (judge) => {
                // hasVoted отличает отсутствие голоса от голоса против
                const hasVoted = await client.readContract({
                  ...contract,
                  functionName: "hasVoted",
                  args: [id, judge],
                });

                if (!hasVoted) return;

                const support = await client.readContract({
                  ...contract,
                  functionName: "votes",
                  args: [id, judge],
                });

                judgeVotes[judge] = support ? "for" : "against";
              }),
            );
          }

          return {
            id,
            quest: { ...result, status, category },
            votingDeadline: result.deadline + votingPeriod,
            judgeVotes,
          };
        }),
      ).catch((error: unknown) => {
        // для несуществующего id сохраняется экран "квест не найден"
        if (questId !== undefined && error instanceof BaseError) {
          const revert = error.walk(
            (cause) => cause instanceof ContractFunctionRevertedError,
          );

          if (
            revert instanceof ContractFunctionRevertedError &&
            revert.data?.errorName === "QuestNotFound"
          ) {
            return [];
          }
        }

        throw error;
      });
    },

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
  // прямая ссылка загружает квест по его номеру в контракте
  return useQuestQuery((quests) => quests[0], id);
}

export function useQuestTimeline(questId: bigint, proofURI?: string) {
  const { chainId } = useAccount();
  const client = usePublicClient({ chainId });
  const questManager =
    chainId === hardhat.id || chainId === sepolia.id
      ? contractAddresses[chainId].questManager
      : undefined;

  return useQuery({
    // даты загружаются отдельно для открытого квеста и выбранного деплоя
    queryKey: [
      "quest-timeline",
      chainId,
      questManager,
      questId.toString(),
      proofURI,
    ],
    enabled: Boolean(client && questManager && proofURI !== undefined),
    staleTime: Infinity,

    queryFn: async () => {
      if (!client || !questManager) {
        throw new Error("QuestManager недоступен в выбранной сети.");
      }

      // события ищутся только для открытого квеста
      const eventOptions = {
        address: questManager,
        abi: questManagerAbi,
        args: { questId },
        fromBlock: 0n,
        strict: true,
      } as const;

      const [createdLogs, proofLogs] = await Promise.all([
        client.getContractEvents({
          ...eventOptions,
          eventName: "QuestCreated",
        }),
        proofURI
          ? client.getContractEvents({
              ...eventOptions,
              eventName: "ProofSubmitted",
            })
          : [],
      ]);

      const createdBlock = createdLogs[0]?.blockNumber;
      const proofBlock = proofLogs[0]?.blockNumber;

      // события содержат номера блоков, время берется из самих блоков
      const [createdAt, proofSubmittedAt] = await Promise.all([
        typeof createdBlock === "bigint"
          ? client
              .getBlock({ blockNumber: createdBlock })
              .then((block) => block.timestamp)
          : undefined,
        typeof proofBlock === "bigint"
          ? client
              .getBlock({ blockNumber: proofBlock })
              .then((block) => block.timestamp)
          : undefined,
      ]);

      return { createdAt, proofSubmittedAt };
    },
  });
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

type CountdownAnchor = {
  blockTime: bigint;
  startedAt: number;
};

// точка отсчета сохраняется при переходах между экранами
const countdownAnchors = new Map<number, CountdownAnchor>();

function readCountdownSample(
  blockTime: bigint | undefined,
  chainId: number | undefined,
) {
  if (chainId === undefined) return undefined;

  const anchor = countdownAnchors.get(chainId);
  if (!anchor || anchor.blockTime !== blockTime) return undefined;

  return {
    chainId,
    blockTime: anchor.blockTime,
    elapsedSeconds: BigInt(
      Math.floor((performance.now() - anchor.startedAt) / 1000),
    ),
  };
}

export function useQuestCountdown(
  blockTime: bigint | undefined,
  chainId: number | undefined,
) {
  // при открытии экрана подхватывается уже прошедшее время
  const [sample, setSample] = useState(() =>
    readCountdownSample(blockTime, chainId),
  );

  useEffect(() => {
    if (blockTime === undefined || chainId === undefined) return;

    // время отсчета обновляется при получении нового блока сети
    if (countdownAnchors.get(chainId)?.blockTime !== blockTime) {
      countdownAnchors.set(chainId, {
        blockTime,
        startedAt: performance.now(),
      });
    }

    const timer = window.setInterval(() => {
      setSample(readCountdownSample(blockTime, chainId));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [blockTime, chainId]);

  if (!sample || sample.blockTime !== blockTime || sample.chainId !== chainId) {
    return 0n;
  }

  return sample.elapsedSeconds;
}

export function formatQuestCountdown(secondsLeft: bigint) {
  // до подтверждения истечения срока новым блоком таймер держится на нуле
  const remaining = secondsLeft > 0n ? secondsLeft : 0n;
  const days = remaining / 86_400n;
  const hours = (remaining % 86_400n) / 3_600n;
  const minutes = (remaining % 3_600n) / 60n;
  const seconds = remaining % 60n;

  const clock = [hours, minutes, seconds]
    .map((part) => part.toString().padStart(2, "0"))
    .join(":");

  return days > 0n ? `${days} д ${clock}` : clock;
}
