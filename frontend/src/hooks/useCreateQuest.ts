import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import type { Quest } from "../types/quest";

// параметры создания квеста из интерфейса контракта
type CreateQuestInput = Pick<
  Quest,
  "description" | "stake" | "deadline" | "judges" | "category"
>;

type QuestCreationStep = "approve" | "createQuest";

type QuestCreationProgress =
  | { phase: "idle" }
  | { phase: "wallet"; step: QuestCreationStep; input: CreateQuestInput }
  | { phase: "block"; step: QuestCreationStep }
  | { phase: "done" }
  | { phase: "error"; step: QuestCreationStep; message: string };

type QuestTransaction = {
  step: QuestCreationStep;
  input: CreateQuestInput;
};

async function sendMockTransaction({ step, input }: QuestTransaction) {
  // TODO после деплоя вызвать approve или createQuest через кошелек
  // и дождаться подтверждения транзакции в сети
  if (step === "approve") {
    console.log("approve", { stake: input.stake });
  } else {
    console.log("createQuest", input);
  }

  // задержка имитирует ожидание блока
  await new Promise<void>((resolve) => setTimeout(resolve, 1_000));
}

export function useCreateQuest() {
  const [progress, setProgress] = useState<QuestCreationProgress>({
    phase: "idle",
  });
  const { mutate: sendTransaction } = useMutation({
    mutationFn: sendMockTransaction,
  });
  const isPending = progress.phase === "wallet" || progress.phase === "block";

  function reset() {
    setProgress({ phase: "idle" });
  }

  function start(input: CreateQuestInput) {
    // создание квеста начинается с разрешения на списание ставки
    setProgress({ phase: "wallet", step: "approve", input });
  }

  function confirm(onCreated: () => void) {
    if (progress.phase !== "wallet") return;

    const { input, step } = progress;
    setProgress({ phase: "block", step });

    sendTransaction(
      { step, input },
      {
        onSuccess: () => {
          // второй шаг открывается после подтверждения первого
          if (step === "approve") {
            setProgress({ phase: "wallet", step: "createQuest", input });
            return;
          }

          setProgress({ phase: "done" });
          onCreated();
        },
        onError: () => {
          setProgress({
            phase: "error",
            step,
            message: "Транзакция не прошла. Попробуй ещё раз.",
          });
        },
      },
    );
  }

  function cancel() {
    if (progress.phase !== "wallet") return;

    // отмена прерывает текущий шаг, сохраняя поля формы
    setProgress({
      phase: "error",
      step: progress.step,
      message: "Запрос отклонён в кошельке.",
    });
  }

  return { progress, isPending, reset, start, confirm, cancel };
}
