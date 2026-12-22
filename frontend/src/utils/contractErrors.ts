import { BaseError, ContractFunctionRevertedError } from "viem";

// сообщения выбираются по имени ошибки из ABI контракта
const contractErrorMessages = new Map([
  ["InvalidStake", "Ставка вне допустимого диапазона."],
  ["InvalidDeadline", "Выбери дедлайн позже текущего времени сети."],
  ["InvalidJudges", "Выбери 3, 5 или 7 судей."],
  ["DuplicateJudge", "Адреса судей должны быть разными."],
  ["PlayerCannotBeJudge", "Автор квеста не может быть его судьёй."],
  ["InsufficientLevel", "Для судейства нужен уровень 2 или выше."],
  ["DailyVoteLimitExceeded", "Дневной лимит голосований судьи исчерпан."],
  ["NotJudge", "Этот кошелёк не назначен судьёй квеста."],
  ["AlreadyVoted", "Ты уже проголосовала за этот квест."],
  ["NotQuestCreator", "Отправить пруф может только автор квеста."],
  ["EmptyDescription", "Введи название квеста."],
  ["EmptyProofURI", "Введи ссылку на пруф."],
  ["ProofDeadlinePassed", "Срок отправки пруфа уже истёк."],
  ["ProofDeadlineNotPassed", "Срок отправки пруфа ещё не истёк."],
  ["VotingDeadlinePassed", "Голосование по этому квесту уже закончилось."],
  ["VotingDeadlineNotPassed", "Голосование ещё идёт. Дождись его окончания."],
  ["QuestNotFound", "Квест не найден."],
  ["WrongStatus", "Это действие недоступно в текущем состоянии квеста."],
  ["InsufficientBalance", "На кошельке недостаточно GOLD для ставки."],
  ["InsufficientAllowance", "Подтверди разрешение на списание ставки."],
  ["InsufficientTreasury", "В казне гильдии недостаточно GOLD для выплаты."],
  ["ERC20InsufficientBalance", "На кошельке недостаточно GOLD."],
  ["ERC20InsufficientAllowance", "Подтверди разрешение на списание GOLD."],
]);

export function getContractErrorMessage(error: unknown, fallback: string) {
  if (error instanceof BaseError) {
    // viem может вложить причину отказа контракта в общую ошибку вызова
    const revert = error.walk(
      (cause) => cause instanceof ContractFunctionRevertedError,
    );

    if (revert instanceof ContractFunctionRevertedError) {
      const errorName = revert.data?.errorName;

      if (errorName) {
        return contractErrorMessages.get(errorName) ?? fallback;
      }
    }

    return fallback;
  }

  return error instanceof Error ? error.message : fallback;
}
