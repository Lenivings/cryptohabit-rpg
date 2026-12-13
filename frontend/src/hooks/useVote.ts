import { useMutation } from "@tanstack/react-query";

type VoteInput = {
  questId: bigint;
  support: boolean;
};

export function useVote() {
  return useMutation({
    mutationFn: async (input: VoteInput) => {
      // в консоли видны номер квеста и выбранный голос
      console.log("vote", input);

      // задержка имитирует ожидание ответа
      await new Promise<void>((resolve) => setTimeout(resolve, 1_000));
    },
  });
}
