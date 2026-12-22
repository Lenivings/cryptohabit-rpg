import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  BaseError,
  UserRejectedRequestError,
  isAddressEqual,
  type Hash,
} from "viem";
import {
  useAccount,
  useConfig,
  usePublicClient,
  useWriteContract,
} from "wagmi";
import { getAccount } from "wagmi/actions";
import { hardhat, sepolia } from "wagmi/chains";
import { readContractQueryKey } from "wagmi/query";
import {
  contractAddresses,
  goldTokenAbi,
  guildRewardsAbi,
  questManagerAbi,
} from "../config/contracts";
import type { Quest } from "../types/quest";

// из формы передаются только поля, которые принимает createQuest
type CreateQuestInput = Pick<
  Quest,
  "description" | "stake" | "deadline" | "judges" | "category"
>;

// создание квеста состоит из разрешения на списание и создания записи в контракте
type QuestCreationStep = "approve" | "createQuest";

// wallet означает ожидание решения в кошельке, block - ожидание результата в сети
// unconfirmed означает, что транзакция уже отправлена, но ее результат пока неизвестен
type QuestCreationProgress =
  | { phase: "idle" }
  | { phase: "checking" }
  | { phase: "wallet"; step: QuestCreationStep }
  | { phase: "block"; step: QuestCreationStep }
  | { phase: "cancelled" }
  | { phase: "unconfirmed"; hash: Hash }
  | { phase: "done" }
  | { phase: "error"; message: string };

export function useCreateQuest() {
  const { address, chainId } = useAccount();
  const config = useConfig();

  // кошелек отправляет транзакции, клиент выбранной сети читает блоки и квитанции
  const client = usePublicClient({ chainId });
  const { writeContractAsync } = useWriteContract();
  const queryClient = useQueryClient();

  const [progress, setProgress] = useState<QuestCreationProgress>({
    phase: "idle",
  });

  // блокировка срабатывает сразу, еще до того как React успеет обновить кнопку
  const isSending = useRef(false);

  // при уходе со страницы после approve второй запрос в кошелек не открывается
  const isMounted = useRef(false);

  useEffect(() => {
    isMounted.current = true;

    return () => {
      isMounted.current = false;
    };
  }, []);

  // поля формы блокируются и во время проверки срока, и во время обоих шагов
  const isPending =
    progress.phase === "checking" ||
    progress.phase === "wallet" ||
    progress.phase === "block";

  function reset() {
    // состояние можно очистить перед новой попыткой, если нет незавершенной отправки
    if (!isSending.current && progress.phase !== "unconfirmed") {
      setProgress({ phase: "idle" });
    }
  }

  async function start(input: CreateQuestInput, onCreated: () => void) {
    // повторное нажатие не запускает еще одну цепочку транзакций
    // при неизвестном результате сохраняется хеш уже отправленной транзакции
    if (isSending.current || progress.phase === "unconfirmed") return;

    // адреса токена и менеджера берутся из деплоя сети, выбранной в кошельке
    const deployment =
      chainId === hardhat.id || chainId === sepolia.id
        ? contractAddresses[chainId]
        : undefined;
    const goldToken = deployment?.goldToken;
    const questManager = deployment?.questManager;
    const guildRewards = deployment?.guildRewards;

    if (
      !address ||
      chainId === undefined ||
      !client ||
      !goldToken ||
      !questManager
    ) {
      setProgress({
        phase: "error",
        message:
          "Контракты недоступны в выбранной сети. Проверь подключение кошелька.",
      });
      return;
    }

    async function waitForStep(hash: Hash, step: QuestCreationStep) {
      // к этому моменту кошелек уже вернул хеш, теперь нужен результат в блоке
      setProgress({ phase: "block", step });
      const replacement = { cancelled: false, replaced: false };

      // ускорение оставляет исходное действие, а отмена или замена могут изменить результат
      // при сбое ожидания квитанция дополнительно запрашивается по исходному хешу
      const receipt = await client!
        .waitForTransactionReceipt({
          hash,
          onReplaced: ({ reason }) => {
            replacement.cancelled = reason === "cancelled";
            replacement.replaced = reason === "replaced";
          },
        })
        .catch(() =>
          client!.getTransactionReceipt({ hash }).catch(() => undefined),
        );

      if (replacement.cancelled) {
        setProgress({ phase: "cancelled" });
        return false;
      }

      if (replacement.replaced) {
        throw new Error(
          "Транзакция была заменена другим действием в кошельке.",
        );
      }

      // отсутствие квитанции не означает, что операция отменена
      // хеш остается на экране, чтобы можно было проверить уже отправленную транзакцию
      if (!receipt) {
        setProgress({ phase: "unconfirmed", hash });
        return false;
      }

      // транзакция может попасть в блок, но завершиться откатом
      // следующий шаг доступен только после квитанции со статусом success
      if (receipt.status !== "success") {
        throw new Error(
          step === "approve"
            ? "Разрешение на списание GOLD не прошло."
            : "Транзакция создания квеста не прошла.",
        );
      }

      return true;
    }

    isSending.current = true;
    setProgress({ phase: "checking" });

    try {
      // контракт проверяет дедлайн по времени блока
      // на локальной ноде время сети может отличаться от времени браузера
      const block = await client.getBlock();
      if (input.deadline <= block.timestamp) {
        throw new Error(
          "Выбери срок подачи доказательства позже текущего времени сети.",
        );
      }

      if (!isMounted.current) return;

      // approve разрешает QuestManager списать ровно указанную ставку
      // сама ставка будет списана при выполнении createQuest
      setProgress({ phase: "wallet", step: "approve" });
      const approvalHash = await writeContractAsync({
        account: address,
        chainId,
        address: goldToken,
        abi: goldTokenAbi,
        functionName: "approve",
        args: [questManager, input.stake],
      });

      // второй запрос открывается только после успешного approve в блоке
      if (!(await waitForStep(approvalHash, "approve"))) return;
      if (!isMounted.current) return;

      // состояние кошелька читается заново после ожидания блока
      // разрешение связано с исходным аккаунтом и сетью, поэтому при смене операция прерывается
      const currentAccount = getAccount(config);
      if (
        currentAccount.chainId !== chainId ||
        !currentAccount.address ||
        !isAddressEqual(currentAccount.address, address)
      ) {
        setProgress({ phase: "cancelled" });
        return;
      }

      // если пользователь отклонит createQuest, подтвержденный approve останется в сети
      setProgress({ phase: "wallet", step: "createQuest" });
      const creationHash = await writeContractAsync({
        account: address,
        chainId,
        address: questManager,
        abi: questManagerAbi,
        functionName: "createQuest",
        args: [
          input.description,
          input.stake,
          input.deadline,
          input.judges,
          input.category,
        ],
      });

      if (!(await waitForStep(creationHash, "createQuest"))) return;

      // списки обновляются для всей сети, потому что квест появится у автора и у судей
      // баланс автора перечитывается после списания ставки
      const refreshQueries = [
        queryClient.invalidateQueries({ queryKey: ["quests", chainId] }),
        queryClient.invalidateQueries({
          queryKey: readContractQueryKey({
            address: goldToken,
            abi: goldTokenAbi,
            chainId,
            functionName: "balanceOf",
            args: [address],
          }),
        }),
      ];

      // профиль обновляет данные автора из того же запроса getStats
      if (guildRewards) {
        refreshQueries.push(
          queryClient.invalidateQueries({
            queryKey: readContractQueryKey({
              address: guildRewards,
              abi: guildRewardsAbi,
              chainId,
              functionName: "getStats",
              args: [address],
            }),
          }),
        );
      }

      await Promise.all(refreshQueries);

      // форма очищается только после подтвержденного создания квеста
      if (isMounted.current) {
        setProgress({ phase: "done" });
        onCreated();
      }
    } catch (error) {
      // отказ может быть вложен в ошибку вызова, поэтому проверяется цепочка причин
      const wasRejected =
        error instanceof UserRejectedRequestError ||
        (error instanceof BaseError &&
          error.walk(
            (cause) => cause instanceof UserRejectedRequestError,
          ) instanceof UserRejectedRequestError);

      // отказ пользователя отображается отдельным состоянием "Отменено"
      if (wasRejected) {
        setProgress({ phase: "cancelled" });
      } else {
        setProgress({
          phase: "error",
          message:
            error instanceof BaseError
              ? error.shortMessage
              : error instanceof Error
                ? error.message
                : "Не удалось создать квест.",
        });
      }
    } finally {
      // после завершения или ошибки снимается защита от повторного нажатия
      isSending.current = false;
    }
  }

  return { progress, isPending, reset, start };
}
