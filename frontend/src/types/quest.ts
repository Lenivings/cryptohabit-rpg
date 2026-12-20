import type { Address } from "viem";

// порядок статусов совпадает с enum Status в IQuestManager
export const questStatuses = {
  Active: 0,
  ProofSubmitted: 1,
  Completed: 2,
  Failed: 3,
  Expired: 4,
} as const;

export type QuestStatus = (typeof questStatuses)[keyof typeof questStatuses];

// номера сфер совпадают с enum Category в IQuestManager
export const questCategories = {
  Sport: 0,
  Study: 1,
  Code: 2,
  Routine: 3,
  Focus: 4,
} as const;

export type QuestCategory =
  (typeof questCategories)[keyof typeof questCategories];

// подписи сфер для формы и карточек
export const questCategoryLabels: Record<QuestCategory, string> = {
  [questCategories.Sport]: "Спорт",
  [questCategories.Study]: "Учёба",
  [questCategories.Code]: "Код",
  [questCategories.Routine]: "Режим",
  [questCategories.Focus]: "Фокус",
};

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
  category: QuestCategory;
};

// идентификатор, даты и голоса судей хранятся отдельно от структуры квеста
export type QuestEntry = {
  id: bigint;
  quest: Quest;
  createdAt?: bigint;
  judgeVotes?: Partial<Record<Address, "for" | "against">>;
  proofSubmittedAt?: bigint;
  // описание пруфа хранится отдельно от структуры квеста в контракте
  proofDescription?: string;
};
