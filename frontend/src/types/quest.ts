import type { Address } from "viem";

// порядок статусов совпадает с enum Status в IQuestManager
export const questStatuses = {
  Active: 0,
  ProofSubmitted: 1,
  Completed: 2,
  Failed: 3,
} as const;

export type QuestStatus = (typeof questStatuses)[keyof typeof questStatuses];

// поля структуры Quest из IQuestManager
export type Quest = {
  player: Address;
  description: string;
  stake: bigint;
  deadline: bigint;
  judges: readonly Address[];
  proofURI: string;
  votesFor: bigint;
  votesAgainst: bigint;
  status: QuestStatus;
};

// идентификатор передается отдельно от структуры квеста
export type QuestEntry = {
  id: bigint;
  quest: Quest;
};
