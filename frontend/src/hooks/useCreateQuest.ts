import { useMutation } from "@tanstack/react-query";
import type { Quest } from "../types/quest";

// параметры создания квеста из интерфейса контракта
type CreateQuestInput = Pick<
  Quest,
  "description" | "stake" | "deadline" | "judges" | "category"
>;

export function useCreateQuest() {
  return useMutation({
    mutationFn: async (input: CreateQuestInput) => {
      // в консоли видны данные, которые передала форма
      console.log("createQuest", input);

      // задержка имитирует ожидание ответа
      await new Promise<void>((resolve) => setTimeout(resolve, 1_000));
    },
  });
}
