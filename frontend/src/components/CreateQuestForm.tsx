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
} from "../config/contracts";
import { useCreateQuest } from "../hooks/useCreateQuest";
import { questCategories, questCategoryLabels } from "../types/quest";

// GOLD хранится в минимальных единицах с 18 знаками после запятой
const goldDecimals = 18;
const defaultStake = "30";
const minStake = parseUnits(defaultStake, goldDecimals);
const maxStake = parseUnits("60000", goldDecimals);
const minJudgeReward = parseUnits("3", goldDecimals);
const minJudgeLevel = 2n;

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

  // дробную ставку можно ввести через запятую или точку
  const stakeText = String(data.get("stake") ?? "")
    .trim()
    .replace(",", ".");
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

  return { stakeText, category, judgeCount, judges };
}

const initialDraft: ReturnType<typeof readQuestDraft> = {
  stakeText: defaultStake,
  category: undefined,
  judgeCount: judgeCounts[0],
  judges: [],
};

function formatGold(amount: bigint) {
  return `${formatUnits(amount, goldDecimals).replace(".", ",")} GOLD`;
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

  // адреса контрактов берутся из конфига выбранной сети
  const deployment =
    chainId === hardhat.id || chainId === sepolia.id
      ? contractAddresses[chainId]
      : undefined;
  const goldToken = deployment?.goldToken;
  const guildRewards = deployment?.guildRewards;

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

  // суммы считаются в минимальных единицах GOLD, как в контракте
  const draftStake = stakeFormat.test(draft.stakeText)
    ? parseUnits(draft.stakeText, goldDecimals)
    : null;
  const summaryStake =
    draftStake !== null && draftStake >= minStake && draftStake <= maxStake
      ? draftStake
      : null;

  // успех возвращает ставку и 20% сверху, награда судье составляет от 3 GOLD
  const successReturn =
    summaryStake === null ? null : summaryStake + (summaryStake * 20n) / 100n;
  const reward = summaryStake === null ? null : (summaryStake * 10n) / 100n;
  const judgeReward =
    reward === null ? null : reward < minJudgeReward ? minJudgeReward : reward;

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

    if (!address || isPending) return;

    // перед новой попыткой очищаются сообщения предыдущей
    reset();
    setValidationError("");

    const form = event.currentTarget;
    const data = new FormData(form);
    const description = String(data.get("description") ?? "").trim();
    const { stakeText, category, judgeCount, judges } = readQuestDraft(form);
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

    if (!stakeFormat.test(stakeText)) {
      setValidationError("Введи ставку числом, например 30 или 32,5.");
      return;
    }

    const stake = parseUnits(stakeText, goldDecimals);

    if (stake < minStake || stake > maxStake) {
      setValidationError("Ставка должна быть от 30 до 60 000 GOLD.");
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
        setValidationError("У каждого судьи должен быть уровень 2 или выше.");
        return;
      }

      if (levels.some((level) => level === undefined)) {
        setValidationError("Уровни судей ещё не получены. Попробуй ещё раз.");
        return;
      }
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
      onReset={() => setDraft(initialDraft)}
    >
      <div className="create-quest__form">
        {/* поля блокируются, пока идет подтверждение или ожидание блока */}
        <fieldset disabled={isPending}>
          <div className="create-quest__field">
            <label className="create-quest__label" htmlFor="quest-name">
              Название привычки
            </label>

            <input
              className="create-quest__input"
              id="quest-name"
              name="description"
              maxLength={60}
              aria-describedby="quest-name-hint"
              required
            />

            <p className="create-quest__hint" id="quest-name-hint">
              Коротко и проверяемо. До 60 символов.
            </p>
          </div>

          <div className="create-quest__field">
            <label className="create-quest__label" htmlFor="quest-proof-plan">
              Как докажешь
            </label>

            <textarea
              className="create-quest__proof-plan"
              id="quest-proof-plan"
              name="proofPlan"
              placeholder="Фото страниц с датой, ссылка на заметки…"
            />
          </div>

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
              {categoryOptions.map((category) => (
                <label className="create-quest__option" key={category}>
                  <input
                    type="radio"
                    name="category"
                    value={category}
                    required
                  />
                  <span>{questCategoryLabels[category]}</span>
                </label>
              ))}
            </div>

            <p className="create-quest__hint" id="quest-category-hint">
              От сферы зависит, какой предмет может выпасть.
            </p>
          </div>

          <div className="create-quest__row">
            <div className="create-quest__field">
              <label className="create-quest__label" htmlFor="quest-stake">
                Ставка
              </label>

              <div className="create-quest__box">
                <input
                  className="create-quest__input"
                  id="quest-stake"
                  name="stake"
                  inputMode="decimal"
                  defaultValue={defaultStake}
                  aria-describedby="quest-stake-hint"
                  required
                />
                <span className="create-quest__gold">GOLD</span>
              </div>

              <div id="quest-stake-hint">
                <p className="create-quest__hint">
                  Минимум 30 GOLD, максимум 60 000 GOLD
                </p>
                {goldBalance !== undefined && (
                  <p className="create-quest__balance">
                    На кошельке {formatGold(goldBalance)}
                  </p>
                )}
              </div>
            </div>

            <div className="create-quest__field">
              <label className="create-quest__label" htmlFor="quest-deadline">
                Дедлайн
              </label>

              <div className="create-quest__box">
                <input
                  className="create-quest__input"
                  id="quest-deadline"
                  name="deadline"
                  type="datetime-local"
                  aria-describedby="quest-deadline-hint"
                  required
                />
              </div>

              <p className="create-quest__hint" id="quest-deadline-hint">
                Потом 2 дня на голосование судей.
              </p>
            </div>
          </div>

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
                const isLowLevel = level !== undefined && level < minJudgeLevel;
                const isOwnAddress = judge === address?.toLowerCase();
                const isDuplicate =
                  draft.judges.filter((value) => value.toLowerCase() === judge)
                    .length > 1;
                const isEligible =
                  level !== undefined &&
                  level >= minJudgeLevel &&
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

                    <div className="create-quest__box" data-error={isLowLevel}>
                      <input
                        className="create-quest__input"
                        name="judges"
                        aria-label={`Адрес судьи ${index + 1}`}
                        aria-describedby={
                          isLowLevel
                            ? `quest-judges-hint ${errorId}`
                            : "quest-judges-hint"
                        }
                        aria-invalid={isLowLevel || undefined}
                        placeholder="0x… адрес судьи"
                        disabled={!isVisible}
                        required
                      />
                      {isLowLevel && (
                        <span
                          className="create-quest__judge-error"
                          id={errorId}
                        >
                          Ур.{String(level)} · нужен 2+
                        </span>
                      )}
                      {isEligible && (
                        <span className="create-quest__judge-check">
                          <span aria-hidden="true">✓</span>
                          <span className="create-quest__sr-only">
                            Судья подходит
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {hasLowLevelJudge && (
              <p className="create-quest__judges-warning" role="status">
                Судья должен быть не ниже 2-го уровня. Замени{" "}
                {lowLevelJudgePosition} судью
              </p>
            )}

            <p className="create-quest__judges-hint" id="quest-judges-hint">
              Адреса разные, себя добавить нельзя.
            </p>
          </div>

          <div className="create-quest__actions">
            <a className="create-quest__cancel" href="#list">
              Отмена
            </a>

            <button
              className="create-quest__submit"
              type="submit"
              disabled={hasLowLevelJudge}
            >
              {submitLabel}
            </button>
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
              {successReturn === null ? "—" : formatGold(successReturn)}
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
            <dd>{judgeReward === null ? "—" : formatGold(judgeReward)}</dd>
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
