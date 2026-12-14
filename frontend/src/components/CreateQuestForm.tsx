import { useState, type FormEvent } from "react";
import { isAddress, isAddressEqual, parseUnits, type Address } from "viem";
import { useAccount } from "wagmi";
import { useCreateQuest } from "../hooks/useCreateQuest";
import { questCategories, questCategoryLabels } from "../types/quest";

// GOLD хранится в минимальных единицах с 18 знаками после запятой
const goldDecimals = 18;
const minStake = parseUnits("10", goldDecimals);
const maxStake = parseUnits("60000", goldDecimals);

// варианты для формы берутся из того же списка, что и номера сфер
const categoryOptions = Object.values(questCategories);

export default function CreateQuestForm() {
  const { address } = useAccount();
  const {
    mutate: createQuest,
    isPending,
    isSuccess,
    isError,
    reset,
  } = useCreateQuest();
  const [validationError, setValidationError] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!address || isPending) return;

    // перед новой попыткой очищаются сообщения предыдущей
    reset();
    setValidationError("");

    const form = event.currentTarget;
    const data = new FormData(form);
    const description = String(data.get("description") ?? "").trim();
    const categoryText = String(data.get("category") ?? "");

    // дробную ставку можно ввести через запятую или точку
    const stakeText = String(data.get("stake") ?? "")
      .trim()
      .replace(",", ".");
    const deadlineText = String(data.get("deadline") ?? "");
    const judges = String(data.get("judges") ?? "")
      .split(/[\s,]+/)
      .filter(Boolean);

    if (!description) {
      setValidationError("Введи описание квеста.");
      return;
    }

    // из формы приходит строка, а контракту нужен номер сферы
    const category = categoryOptions.find(
      (value) => String(value) === categoryText,
    );

    // undefined означает, что сфера не выбрана, а 0 - это Спорт
    if (category === undefined) {
      setValidationError("Выбери сферу квеста.");
      return;
    }

    if (!/^\d+(\.\d{1,18})?$/.test(stakeText)) {
      setValidationError("Введи ставку числом, например 10 или 12,5.");
      return;
    }

    const stake = parseUnits(stakeText, goldDecimals);

    if (stake < minStake || stake > maxStake) {
      setValidationError("Ставка должна быть от 10 до 60 000 GOLD.");
      return;
    }

    // дата из формы переводится в секунды для контракта
    const deadline = Math.floor(new Date(deadlineText).getTime() / 1000);
    const now = Math.floor(Date.now() / 1000);

    if (!Number.isFinite(deadline) || deadline <= now) {
      setValidationError("Выбери срок подачи доказательства в будущем.");
      return;
    }

    // по правилам квеста можно назначить 3, 5 или 7 судей
    if (![3, 5, 7].includes(judges.length)) {
      setValidationError("Укажи 3, 5 или 7 судей.");
      return;
    }

    if (!judges.every((judge): judge is Address => isAddress(judge))) {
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

    // форма очищается после успешной отправки
    createQuest(
      { description, stake, deadline: BigInt(deadline), judges, category },
      { onSuccess: () => form.reset() },
    );
  }

  return (
    <form onSubmit={handleSubmit}>
      {/* поля блокируются, пока запрос в обработке */}
      <fieldset disabled={isPending}>
        <legend>Новый квест</legend>

        <p>
          <label>
            Описание квеста
            <br />
            <input name="description" required />
          </label>
        </p>

        <p>
          <label>
            Сфера квеста
            <br />
            <select name="category" defaultValue="" required>
              <option value="" disabled>
                Выбери сферу
              </option>
              {categoryOptions.map((category) => (
                <option key={category} value={category}>
                  {questCategoryLabels[category]}
                </option>
              ))}
            </select>
          </label>
        </p>

        <p>
          <label>
            Ставка в GOLD
            <br />
            <input
              name="stake"
              inputMode="decimal"
              defaultValue="10"
              required
            />
          </label>
        </p>

        <p>
          <label>
            Срок подачи доказательства
            <br />
            <input name="deadline" type="datetime-local" required />
          </label>
        </p>

        <p>
          <label>
            Адреса судей, по одному на строку
            <br />
            <textarea name="judges" rows={3} required />
          </label>
        </p>

        <button type="submit">
          {isPending ? "Отправляем..." : "Создать квест"}
        </button>
      </fieldset>

      {validationError && <p role="alert">{validationError}</p>}
      {isError && <p role="alert">Не удалось отправить запрос.</p>}
      {isSuccess && <p role="status">Запрос на создание квеста отправлен.</p>}
    </form>
  );
}
