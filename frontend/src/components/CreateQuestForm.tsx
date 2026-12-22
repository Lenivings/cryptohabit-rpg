import { useState, type FormEvent } from "react";
import {
  formatUnits,
  isAddress,
  isAddressEqual,
  parseUnits,
  zeroAddress,
  type Address,
} from "viem";
import { useAccount, useReadContract, useReadContracts } from "wagmi";
import { hardhat, sepolia } from "wagmi/chains";
import {
  contractAddresses,
  goldTokenAbi,
  guildRewardsAbi,
  questManagerAbi,
} from "../config/contracts";
import { useCreateQuest } from "../hooks/useCreateQuest";
import { useQuestRewardAmounts } from "../hooks/useQuests";
import { Button, Chip, Field } from "./ui";
import { questCategories, questCategoryLabels } from "../types/quest";

// GOLD хранится в минимальных единицах с 18 знаками после запятой
const goldDecimals = 18;
const minJudgeLevel = 2n;
const judgeLevelRequirement = `Судья должен быть от ${minJudgeLevel}-го уровня`;

// варианты для формы берутся из того же списка, что и номера сфер
const categoryOptions = Object.values(questCategories);
const stakeFormat = /^\d+(\.\d{1,18})?$/;
const judgeCounts = [3, 5, 7];
const judgePositions = [
  "первого",
  "второго",
  "третьего",
  "четвёртого",
  "пятого",
  "шестого",
  "седьмого",
];

// одни и те же поля читаются для итога и при отправке формы
function readQuestDraft(form: HTMLFormElement) {
  const data = new FormData(form);
  const categoryText = String(data.get("category") ?? "");
  const category = categoryOptions.find(
    (value) => String(value) === categoryText,
  );
  const judgeCount = Number(data.get("judgeCount") ?? judgeCounts[0]);

  // после переключения читаются только адреса выбранного набора
  const judges = Array.from(
    form.querySelectorAll<HTMLInputElement>('input[name="judges"]'),
  )
    .slice(0, judgeCount)
    .map((input) => input.value.trim());

  return { category, judgeCount, judges };
}

const initialDraft: ReturnType<typeof readQuestDraft> = {
  category: undefined,
  judgeCount: judgeCounts[0],
  judges: [],
};

// целая часть форматируется с разделением тысяч, дробная сохраняет исходную точность
function formatGoldAmount(amount: bigint) {
  const [whole, fraction] = formatUnits(amount, goldDecimals).split(".");
  const formattedWhole = new Intl.NumberFormat("ru-RU").format(BigInt(whole));

  return fraction ? `${formattedWhole},${fraction}` : formattedWhole;
}

function formatGold(amount: bigint) {
  return `${formatGoldAmount(amount)} GOLD`;
}

const transactionButtonText = {
  approve: {
    wallet: "Разреши списание GOLD",
    block: "Ждём подтверждение списания…",
  },
  createQuest: {
    wallet: "Подтверди создание квеста",
    block: "Создаём квест…",
  },
};

export default function CreateQuestForm() {
  const { address, chainId } = useAccount();
  const { progress, isPending, reset, start, confirm, cancel } =
    useCreateQuest();
  const [validationError, setValidationError] = useState("");
  const [draft, setDraft] = useState(initialDraft);
  const [stakeInput, setStakeInput] = useState<string>();

  // адреса контрактов берутся из конфига выбранной сети
  const deployment =
    chainId === hardhat.id || chainId === sepolia.id
      ? contractAddresses[chainId]
      : undefined;
  const goldToken = deployment?.goldToken;
  const guildRewards = deployment?.guildRewards;

  const questManager = deployment?.questManager;

  // границы ставки читаются из QuestManager в сети подключенного кошелька
  // значения постоянны для конкретного контракта, поэтому повторная загрузка не требуется
  const stakeLimitOptions = {
    address: questManager,
    abi: questManagerAbi,
    chainId,
    query: { enabled: Boolean(questManager), staleTime: Infinity },
  };

  const minStakeQuery = useReadContract({
    ...stakeLimitOptions,
    functionName: "MIN_STAKE",
  });

  const maxStakeQuery = useReadContract({
    ...stakeLimitOptions,
    functionName: "MAX_STAKE",
  });

  const minStake = minStakeQuery.data;
  const maxStake = maxStakeQuery.data;
  const hasStakeLimits = minStake !== undefined && maxStake !== undefined;

  // минимум подставляется до первого изменения поля, в том числе после сброса формы
  const stakeInputValue =
    stakeInput ??
    (minStake === undefined ? "" : formatUnits(minStake, goldDecimals));

  // баланс читается из контракта GOLD в сети кошелька
  const { data: goldBalance } = useReadContract({
    address: goldToken,
    abi: goldTokenAbi,
    chainId,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: Boolean(address && goldToken) },
  });

  // уровень читается только для корректных адресов
  const judgeAddresses = [...new Set(draft.judges)].filter(
    (judge): judge is Address => isAddress(judge) && judge !== zeroAddress,
  );

  const { data: judgeStats } = useReadContracts({
    contracts: judgeAddresses.map(
      (judge) =>
        ({
          address: guildRewards,
          abi: guildRewardsAbi,
          functionName: "getStats",
          args: [judge],
          chainId,
        }) as const,
    ),
    query: { enabled: Boolean(guildRewards && judgeAddresses.length) },
  });

  // для каждого введенного адреса запрашивается готовый ответ контракта о дневном лимите
  const { data: judgeVoteLimits } = useReadContracts({
    contracts: judgeAddresses.map(
      (judge) =>
        ({
          address: questManager,
          abi: questManagerAbi,
          functionName: "hasReachedDailyVoteLimit",
          args: [judge],
          chainId,
        }) as const,
    ),
    query: {
      enabled: Boolean(questManager && judgeAddresses.length),
      // ответ обновляется, чтобы учесть новые голоса и начало следующих суток
      refetchInterval: 5_000,
    },
  });

  // ответы привязываются к адресам в порядке запросов
  // false означает, что лимит не исчерпан, undefined - ответ еще не получен или запрос завершился ошибкой
  const judgeVoteLimitsByAddress = new Map(
    judgeAddresses.map((judge, index) => {
      const result = judgeVoteLimits?.[index]?.result;
      return [
        judge.toLowerCase(),
        typeof result === "boolean" ? result : undefined,
      ] as const;
    }),
  );

  const hasJudgeAtVoteLimit = draft.judges.some(
    (judge) => judgeVoteLimitsByAddress.get(judge.toLowerCase()) === true,
  );

  // уровень сопоставляется с адресом, по которому выполнен запрос
  const judgeLevels = new Map(
    judgeAddresses.map((judge, index) => {
      const result = judgeStats?.[index]?.result;
      const level =
        Array.isArray(result) && typeof result[1] === "bigint"
          ? result[1]
          : undefined;

      return [judge.toLowerCase(), level] as const;
    }),
  );

  // подсказка указывает на первого судью с низким уровнем
  const lowLevelJudgeIndex = draft.judges.findIndex((judge) => {
    const level = judgeLevels.get(judge.toLowerCase());
    return level !== undefined && level < minJudgeLevel;
  });
  const hasLowLevelJudge = lowLevelJudgeIndex !== -1;
  const lowLevelJudgePosition = judgePositions[lowLevelJudgeIndex];

  // запятая и точка в поле ставки приводятся к одному формату перед разбором суммы
  const normalizedStake = stakeInputValue.trim().replace(",", ".");
  const draftStake = stakeFormat.test(normalizedStake)
    ? parseUnits(normalizedStake, goldDecimals)
    : null;

  // итог рассчитывается после загрузки границ из контракта и проверки ставки
  const summaryStake =
    hasStakeLimits &&
    draftStake !== null &&
    draftStake >= minStake &&
    draftStake <= maxStake
      ? draftStake
      : null;

  // выплаты считаются по правилам контракта только для ставки в допустимом диапазоне
  const { successReturn, judgeReward } = useQuestRewardAmounts(
    summaryStake ?? undefined,
  );

  // порог большинства считается по выбранному числу судей
  const { judgeCount } = draft;
  const judgeSummary = `${judgeCount} · нужно ${Math.floor(judgeCount / 2) + 1}`;

  let submitLabel = "Создать квест";

  // текст кнопки зависит от текущего шага и ответа кошелька
  if (progress.phase === "wallet" || progress.phase === "block") {
    submitLabel = transactionButtonText[progress.step][progress.phase];
  } else if (progress.phase === "error") {
    submitLabel = "Повторить создание";
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!address || isPending || !hasStakeLimits) return;

    // перед новой попыткой очищаются сообщения предыдущей
    reset();
    setValidationError("");

    const form = event.currentTarget;
    const data = new FormData(form);
    const description = String(data.get("description") ?? "").trim();
    const { category, judgeCount, judges } = readQuestDraft(form);
    const deadlineText = String(data.get("deadline") ?? "");

    if (!description) {
      setValidationError("Введи описание квеста.");
      return;
    }

    // undefined означает, что сфера не выбрана, а 0 - это Спорт
    if (category === undefined) {
      setValidationError("Выбери сферу квеста.");
      return;
    }

    if (draftStake === null) {
      setValidationError(
        "Введи ставку числом. Дробную часть можно отделить точкой или запятой.",
      );
      return;
    }

    const stake = draftStake;

    if (stake < minStake || stake > maxStake) {
      setValidationError(
        `Ставка должна быть от ${formatGoldAmount(minStake)} до ${formatGoldAmount(maxStake)} GOLD.`,
      );
      return;
    }

    // ставка сравнивается с балансом, полученным из контракта GOLD
    if (goldBalance !== undefined && stake > goldBalance) {
      setValidationError(
        `Недостаточно GOLD для ставки. На кошельке ${formatGold(goldBalance)}.`,
      );
      return;
    }

    // дата из формы переводится в секунды для контракта
    const deadline = Math.floor(new Date(deadlineText).getTime() / 1000);
    const now = Math.floor(Date.now() / 1000);

    if (!Number.isFinite(deadline) || deadline <= now) {
      setValidationError("Выбери срок подачи доказательства в будущем.");
      return;
    }

    // должно быть заполнено каждое поле выбранного набора
    if (
      !judgeCounts.includes(judgeCount) ||
      judges.length !== judgeCount ||
      judges.some((judge) => !judge)
    ) {
      setValidationError("Заполни все поля с адресами судей.");
      return;
    }

    if (
      !judges.every(
        (judge): judge is Address => isAddress(judge) && judge !== zeroAddress,
      )
    ) {
      setValidationError("Проверь адреса кошельков судей.");
      return;
    }

    // регистр символов не влияет на сравнение адресов
    const uniqueJudges = new Set(judges.map((judge) => judge.toLowerCase()));

    if (uniqueJudges.size !== judges.length) {
      setValidationError("Адреса судей должны быть разными.");
      return;
    }

    // автор квеста не может быть одним из судей
    if (judges.some((judge) => isAddressEqual(judge, address))) {
      setValidationError("Нельзя назначить себя судьёй своего квеста.");
      return;
    }

    // при отправке повторно проверяются уровни выбранных судей
    if (guildRewards) {
      const levels = judges.map((judge) =>
        judgeLevels.get(judge.toLowerCase()),
      );

      if (
        levels.some((level) => level !== undefined && level < minJudgeLevel)
      ) {
        setValidationError(judgeLevelRequirement);
        return;
      }

      if (levels.some((level) => level === undefined)) {
        setValidationError("Уровни судей ещё не получены. Попробуй ещё раз.");
        return;
      }
    }

    // перед отправкой проверяются ответы для адресов, которые сейчас указаны в форме
    // отправка прерывается при исчерпанном лимите или отсутствии ответа хотя бы по одному судье
    const voteLimits = judges.map((judge) =>
      judgeVoteLimitsByAddress.get(judge.toLowerCase()),
    );

    if (voteLimits.includes(true)) {
      setValidationError(
        "Судья исчерпал дневной лимит голосов. Замени его адрес.",
      );
      return;
    }

    if (voteLimits.includes(undefined)) {
      setValidationError(
        "Не удалось проверить дневной лимит всех судей. Попробуй ещё раз.",
      );
      return;
    }

    // первый шаг запускается после проверки всех полей
    start({ description, stake, deadline: BigInt(deadline), judges, category });
  }

  return (
    <form
      className="create-quest__columns"
      onSubmit={handleSubmit}
      onChange={(event) => {
        // итог обновляется при изменении полей
        setDraft(readQuestDraft(event.currentTarget));
      }}
      onReset={() => {
        setDraft(initialDraft);

        // после сброса снова используется минимальная ставка из контракта
        setStakeInput(undefined);
      }}
    >
      <div className="create-quest__form">
        {/* поля блокируются, пока идет подтверждение или ожидание блока */}
        <fieldset disabled={isPending}>
          <div className="create-quest__field">
            {/* Field сам рисует подпись, рамку и подсказку; name нужен форме */}
            <Field
              label="Название привычки"
              id="quest-name"
              name="description"
              maxLength={60}
              hint="Коротко и проверяемо. До 60 символов."
              required
            />

            {/* multiline превращает поле в многострочное */}
            <Field
              label="Как докажешь"
              id="quest-proof-plan"
              name="proofPlan"
              placeholder="Фото страниц с датой, ссылка на заметки…"
              multiline
            />

            <div className="create-quest__field">
              <span className="create-quest__label" id="quest-category-label">
                Сфера
              </span>

              <div
                className="create-quest__chips"
                role="radiogroup"
                aria-labelledby="quest-category-label"
                aria-describedby="quest-category-hint"
              >
                {/* один чип на каждую сферу, все с name="category" */}
                {categoryOptions.map((category) => (
                  <Chip
                    key={category}
                    name="category"
                    value={category}
                    required
                  >
                    {questCategoryLabels[category]}
                  </Chip>
                ))}
              </div>

              <p className="create-quest__hint" id="quest-category-hint">
                От сферы зависит, какой предмет может выпасть.
              </p>
            </div>

            {/* приписка GOLD стоит внутри рамки поля через suffix */}
            <Field
              label="Ставка"
              id="quest-stake"
              name="stake"
              inputMode="decimal"
              value={stakeInputValue}
              onChange={(event) => setStakeInput(event.currentTarget.value)}
              suffix={<span className="create-quest__gold">GOLD</span>}
              hint={
                <>
                  {hasStakeLimits ? (
                    <p>
                      Минимум {formatGold(minStake)}, максимум{" "}
                      {formatGold(maxStake)}
                    </p>
                  ) : (
                    <p>
                      {!questManager ||
                      minStakeQuery.isError ||
                      maxStakeQuery.isError
                        ? "Не удалось получить границы ставки."
                        : "Загружаем допустимый диапазон ставки…"}
                    </p>
                  )}
                  {goldBalance !== undefined && (
                    <p>На кошельке {formatGold(goldBalance)}</p>
                  )}
                </>
              }
              mono
              required
            />

            <Field
              label="Дедлайн"
              id="quest-deadline"
              name="deadline"
              type="datetime-local"
              hint="Потом 2 дня на голосование судей."
              mono
              required
            />

            <div className="create-quest__judges">
              <span className="create-quest__label" id="quest-judges-label">
                Судьи
              </span>

              <div
                className="create-quest__segments"
                role="radiogroup"
                aria-labelledby="quest-judges-label"
              >
                {judgeCounts.map((count) => (
                  <label className="create-quest__option" key={count}>
                    <input
                      type="radio"
                      name="judgeCount"
                      value={count}
                      defaultChecked={count === judgeCounts[0]}
                    />
                    <span>{count}</span>
                  </label>
                ))}
              </div>

              <div className="create-quest__judge-list">
                {judgePositions.map((_, index) => {
                  const isVisible = index < judgeCount;
                  const judge = (draft.judges[index] ?? "").toLowerCase();
                  const level = judgeLevels.get(judge);
                  const isLowLevel =
                    level !== undefined && level < minJudgeLevel;
                  const reachedVoteLimit = judgeVoteLimitsByAddress.get(judge);
                  const hasJudgeError = isLowLevel || reachedVoteLimit === true;
                  const isOwnAddress = judge === address?.toLowerCase();
                  const isDuplicate =
                    draft.judges.filter(
                      (value) => value.toLowerCase() === judge,
                    ).length > 1;
                  const isEligible =
                    level !== undefined &&
                    level >= minJudgeLevel &&
                    reachedVoteLimit === false &&
                    !isOwnAddress &&
                    !isDuplicate;
                  const errorId = `quest-judge-error-${index + 1}`;

                  return (
                    <div
                      className="create-quest__judge"
                      key={index}
                      hidden={!isVisible}
                    >
                      <span aria-hidden="true">{index + 1}.</span>

                      {/* подпись доступна экранному диктору, справа показана причина ошибки или галочка
                          галочка появляется после проверки уровня, лимита и допустимости адреса */}
                      <Field
                        label={`Адрес судьи ${index + 1}`}
                        hideLabel
                        name="judges"
                        aria-describedby={
                          hasJudgeError
                            ? `quest-judges-hint ${errorId}`
                            : "quest-judges-hint"
                        }
                        invalid={hasJudgeError}
                        placeholder="0x… адрес судьи"
                        disabled={!isVisible}
                        mono
                        required
                        suffix={
                          hasJudgeError ? (
                            <span
                              className="create-quest__judge-error"
                              id={errorId}
                            >
                              {isLowLevel
                                ? `Ур.${String(level)} · нужен ${String(minJudgeLevel)}+`
                                : "Лимит голосов исчерпан"}
                            </span>
                          ) : isEligible ? (
                            <span className="create-quest__judge-check">
                              <span aria-hidden="true">✓</span>
                              <span className="create-quest__sr-only">
                                Судья подходит
                              </span>
                            </span>
                          ) : undefined
                        }
                      />
                    </div>
                  );
                })}
              </div>

              {hasLowLevelJudge && (
                <p className="create-quest__judges-warning" role="status">
                  {judgeLevelRequirement}. Замени {lowLevelJudgePosition} судью
                </p>
              )}

              {hasJudgeAtVoteLimit && (
                <p className="create-quest__judges-warning" role="status">
                  Судья исчерпал дневной лимит голосов. Замени его адрес.
                </p>
              )}

              <p className="create-quest__judges-hint" id="quest-judges-hint">
                Адреса разные, себя добавить нельзя.
              </p>
            </div>

            <div className="create-quest__actions">
              <Button href="#list" variant="secondary">
                Отмена
              </Button>

              {/* пока идёт транзакция, кнопка показывает загрузку */}
              <Button
                type="submit"
                disabled={
                  hasLowLevelJudge || hasJudgeAtVoteLimit || !hasStakeLimits
                }
                loading={isPending}
              >
                {submitLabel}
              </Button>
            </div>
          </div>
        </fieldset>

        {validationError && (
          <p className="create-quest__error" role="alert">
            {validationError}
          </p>
        )}

        {/* кнопки имитируют выбор в кошельке и доступны при блокировке полей */}
        {progress.phase === "wallet" && (
          <fieldset>
            <legend>Имитация подтверждения в кошельке</legend>
            <button
              type="button"
              onClick={(event) => {
                const form = event.currentTarget.form;

                // форма очищается после завершения обоих шагов
                confirm(() => form?.reset());
              }}
            >
              Подтвердить
            </button>
            <button type="button" onClick={cancel}>
              Отклонить
            </button>
          </fieldset>
        )}

        {progress.phase === "error" && <p role="alert">{progress.message}</p>}
        {progress.phase === "done" && (
          <p role="status">Тестовое создание квеста завершено.</p>
        )}
      </div>

      <aside
        className="create-quest__summary"
        aria-labelledby="create-quest-summary"
      >
        <h2 id="create-quest-summary">Итог</h2>

        <dl className="create-quest__summary-list">
          <div>
            <dt>Ставка</dt>
            <dd>{summaryStake === null ? "—" : formatGold(summaryStake)}</dd>
          </div>
          <div>
            <dt>Успех: вернётся</dt>
            <dd data-tone="success">
              {successReturn === undefined ? "—" : formatGold(successReturn)}
            </dd>
          </div>
          <div>
            <dt>+ предмет</dt>
            <dd data-tone="item">
              {draft.category === undefined
                ? "—"
                : questCategoryLabels[draft.category]}
            </dd>
          </div>
          <div>
            <dt>Провал: в казну</dt>
            <dd data-tone="loss">
              {summaryStake === null ? "—" : `−${formatGold(summaryStake)}`}
            </dd>
          </div>
        </dl>

        <dl className="create-quest__summary-list">
          <div>
            <dt>Судей</dt>
            <dd>{judgeSummary}</dd>
          </div>
          <div>
            <dt>Награда судье</dt>
            <dd>{judgeReward === undefined ? "—" : formatGold(judgeReward)}</dd>
          </div>
        </dl>

        <p className="create-quest__summary-note">
          Судьям платит казна гильдии, а не ты. Получают только те, кто
          голосовал с большинством.
        </p>
      </aside>
    </form>
  );
}
