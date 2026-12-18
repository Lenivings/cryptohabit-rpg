import { useEffect, useState, type FormEvent, type MouseEvent } from "react";
import { formatUnits, isAddressEqual } from "viem";
import { useAccount } from "wagmi";
import QuestProgressResult from "../components/QuestProgressResult";
import { canFinalizeQuest, useFinalizeQuest } from "../hooks/useFinalizeQuest";
import { useQuestProgressResult } from "../hooks/useQuestProgressResult";
import { useQuest } from "../hooks/useQuests";
import { useSubmitProof } from "../hooks/useSubmitProof";
import { questCategoryLabels, questStatuses } from "../types/quest";
import "../styles/quest-details.css";

type QuestDetailsProps = {
  questId: bigint;
  onBackToBoard: () => void;
};

// подпись и цвет статуса выбираются по состоянию квеста
const statusBadges = {
  [questStatuses.Active]: { label: "Активен", tone: "active" },
  [questStatuses.ProofSubmitted]: { label: "Голосование", tone: "voting" },
  [questStatuses.Completed]: { label: "Выполнен", tone: "completed" },
  [questStatuses.Failed]: { label: "Провален", tone: "failed" },
} as const;

const webProofPrefix = /^https?:\/\//i;

const judgeVoteLabels = {
  for: "За",
  against: "Против",
  waiting: "Ждём",
} as const;

function getCurrentTime() {
  return BigInt(Math.floor(Date.now() / 1000));
}

function formatTimelineDate(timestamp: bigint) {
  // на шкале показываются день, месяц, часы и минуты
  const date = new Date(Number(timestamp) * 1000);
  const dayAndMonth = date.toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
  });
  const hoursAndMinutes = date.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });

  return `${dayAndMonth} · ${hoursAndMinutes}`;
}

export default function QuestDetails({
  questId,
  onBackToBoard,
}: QuestDetailsProps) {
  const { address } = useAccount();
  const { data: entry, isPending, isError } = useQuest(questId);
  const { data: progressResult } = useQuestProgressResult(questId);

  const {
    mutate: submitProof,
    isPending: isSubmittingProof,
    isSuccess: proofSubmitted,
    error: proofError,
    reset: resetProof,
  } = useSubmitProof();

  const {
    mutate: finalizeQuest,
    isPending: isFinalizing,
    isSuccess: questFinalized,
    error: finalizeError,
  } = useFinalizeQuest();

  const [now, setNow] = useState(getCurrentTime);
  const [proofDraft, setProofDraft] = useState("");
  const [proofToConfirm, setProofToConfirm] = useState<string | null>(null);
  const [validationError, setValidationError] = useState("");
  const [copyStatus, setCopyStatus] = useState<"copied" | "error" | null>(null);

  // время обновляется каждую секунду для проверки дедлайнов
  useEffect(() => {
    const timer = window.setInterval(() => setNow(getCurrentTime()), 1_000);

    return () => window.clearInterval(timer);
  }, []);

  function handleBackClick(event: MouseEvent<HTMLAnchorElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;

    // при обычном клике выбирается вкладка доски квестов
    event.preventDefault();
    onBackToBoard();
  }

  // ссылка на доску доступна и при ошибке загрузки, и при неизвестном id
  const backLink = (
    <a className="quest-details__back" href="#list" onClick={handleBackClick}>
      <span aria-hidden="true">←</span> Доска квестов
    </a>
  );

  // закрытый квест показывается по данным транзакции
  if (progressResult) {
    return (
      <section className="quest-details" aria-labelledby="quest-details-title">
        {backLink}
        <header className="quest-details__header">
          <h1 id="quest-details-title">{progressResult.quest.description}</h1>
        </header>
        <QuestProgressResult result={progressResult} />
      </section>
    );
  }

  if (!entry) {
    return (
      <section className="quest-details" aria-label="Страница квеста">
        {backLink}
        {isPending && <p role="status">Загружаем квест...</p>}
        {isError && <p role="alert">Не удалось загрузить квест.</p>}
        {!isPending && !isError && <p>Квест не найден.</p>}
      </section>
    );
  }

  const { quest, votingDeadline, createdAt, proofSubmittedAt, judgeVotes } =
    entry;
  const statusBadge = statusBadges[quest.status];

  // сумма ставки форматируется один раз для плашки и карточки судей
  const stakeLabel = `${formatUnits(quest.stake, 18)} GOLD`;

  // большинство считается от числа назначенных судей
  const judgesCount = quest.judges.length;
  const majority = Math.floor(judgesCount / 2) + 1;
  const votesCast = quest.votesFor + quest.votesAgainst;

  const showJudgeVotes =
    (quest.status === questStatuses.Active || Boolean(quest.proofURI)) &&
    (judgeVotes !== undefined || votesCast === 0n);

  // кликабельными становятся только ссылки http и https
  const hasWebProof = webProofPrefix.test(quest.proofURI);

  // в подписи скрывается протокол, в href сохраняется полный адрес
  const proofLinkLabel =
    quest.proofURI.replace(webProofPrefix, "") || quest.proofURI;

  // время отправки отображается, если у пруфа сохранена дата
  const proofSubmittedDate =
    quest.proofURI && proofSubmittedAt !== undefined
      ? new Date(Number(proofSubmittedAt) * 1000)
      : null;

  const isAuthor = Boolean(address && isAddressEqual(quest.player, address));
  const isActive = quest.status === questStatuses.Active;
  const proofDeadlinePassed = now >= quest.deadline;
  const isVotingOpen =
    quest.status === questStatuses.ProofSubmitted && now < votingDeadline;

  // форма доступна только автору активного квеста до дедлайна
  const canSubmitProof = isAuthor && isActive && !proofDeadlinePassed;
  const isAwaitingConfirmation = proofToConfirm !== null;

  // завершение доступно любому подключенному кошельку, если выполнены условия
  const canFinalize = canFinalizeQuest(entry, now);

  async function handleCopyQuestLink() {
    // в ссылке сохраняется адрес текущего сайта и номер квеста
    const questUrl = new URL(window.location.href);
    questUrl.hash = `quest/${questId}`;

    try {
      await navigator.clipboard.writeText(questUrl.href);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("error");
    }
  }

  function handleProofSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!canSubmitProof || isSubmittingProof || isAwaitingConfirmation) return;

    resetProof();
    setValidationError("");

    const proofURI = proofDraft.trim();

    if (!proofURI) {
      setValidationError("Введи ссылку на доказательство.");
      return;
    }

    if (getCurrentTime() >= quest.deadline) {
      setValidationError("Срок подачи доказательства истёк.");
      return;
    }

    // проверенная ссылка сохраняется до подтверждения
    setProofToConfirm(proofURI);
  }

  function handleProofConfirm() {
    if (proofToConfirm === null || isSubmittingProof) return;

    setProofToConfirm(null);

    // дедлайн повторно проверяется после ожидания подтверждения
    if (getCurrentTime() >= quest.deadline) {
      setValidationError("Срок подачи доказательства истёк.");
      return;
    }

    submitProof({ questId, proofURI: proofToConfirm });
  }

  function handleProofCancel() {
    // ссылка в поле сохраняется для повторной попытки
    setProofToConfirm(null);
    setValidationError("Запрос отклонён в кошельке.");
  }

  return (
    <section className="quest-details" aria-labelledby="quest-details-title">
      {backLink}

      <article>
        <header className="quest-details__header">
          {/* сфера и статус отображаются над названием квеста */}
          <div className="quest-details__badges">
            <span className="quest-details__badge quest-details__badge--sphere">
              {questCategoryLabels[quest.category]}
            </span>
            <span
              className={`quest-details__badge quest-details__badge--${statusBadge.tone}`}
            >
              {statusBadge.label}
            </span>
          </div>

          <div className="quest-details__title-line">
            <h1 id="quest-details-title">{quest.description}</h1>
            <span className="quest-details__stake">{stakeLabel}</span>
          </div>
        </header>

        <div className="quest-details__layout">
          <section className="quest-details__proof">
            <h3>Пруф</h3>

            {quest.proofURI ? (
              <p>
                {hasWebProof ? (
                  <a href={quest.proofURI} target="_blank" rel="noreferrer">
                    {proofLinkLabel}
                  </a>
                ) : (
                  quest.proofURI
                )}
              </p>
            ) : (
              <p>Доказательство ещё не отправлено.</p>
            )}

            {proofSubmittedDate && (
              <p className="quest-details__proof-submitted-at">
                Отправлен{" "}
                <time dateTime={proofSubmittedDate.toISOString()}>
                  {proofSubmittedDate.toLocaleString("ru-RU", {
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
              </p>
            )}

            {canSubmitProof && (
              <form onSubmit={handleProofSubmit}>
                {/* поле недоступно во время подтверждения и отправки */}
                <fieldset
                  disabled={isAwaitingConfirmation || isSubmittingProof}
                >
                  <legend>Отправка доказательства</legend>

                  <label>
                    Ссылка на доказательство
                    <br />
                    <input
                      name="proofURI"
                      inputMode="url"
                      value={proofDraft}
                      onChange={(event) => setProofDraft(event.target.value)}
                      placeholder="https://example.com/proof"
                    />
                  </label>

                  <button type="submit">Отправить пруф</button>
                </fieldset>
              </form>
            )}

            {/* выбор в кошельке имитируется кнопками на странице */}
            {canSubmitProof && isAwaitingConfirmation && (
              <fieldset>
                <legend>Имитация подтверждения в кошельке</legend>
                <p role="status">Подтверди в кошельке</p>

                <button type="button" onClick={handleProofConfirm}>
                  Подтвердить
                </button>

                <button type="button" onClick={handleProofCancel}>
                  Отклонить
                </button>
              </fieldset>
            )}

            {isAuthor &&
              isActive &&
              proofDeadlinePassed &&
              !validationError && <p>Срок подачи доказательства истёк.</p>}

            {isSubmittingProof && <p role="status">Ждём блок</p>}
            {proofSubmitted && <p role="status">Доказательство отправлено.</p>}
            {validationError && <p role="alert">{validationError}</p>}
            {proofError && <p role="alert">{proofError.message}</p>}
          </section>

          <section className="quest-details__judges">
            <h3>Судьи</h3>

            <div className="quest-details__votes">
              <div className="quest-details__vote-marks" aria-hidden="true">
                {quest.judges.map((judge, index) => {
                  const position = BigInt(index);
                  const tone =
                    position < quest.votesFor
                      ? "for"
                      : position < votesCast
                        ? "against"
                        : "waiting";

                  return <span key={judge} data-vote={tone} />;
                })}
              </div>

              <p className="quest-details__vote-count">
                {votesCast.toString()} из {judgesCount} · нужно {majority}
              </p>
            </div>

            {/* в списке адреса сокращаются, полный адрес доступен при наведении */}
            <ul role="list">
              {quest.judges.map((judge) => {
                const vote = judgeVotes?.[judge] ?? "waiting";
                const voteLabel = judgeVoteLabels[vote];

                return (
                  <li
                    key={judge}
                    title={judge}
                    aria-label={
                      showJudgeVotes ? `${judge}, ${voteLabel}` : judge
                    }
                  >
                    <span>
                      {judge.slice(0, 6)}…{judge.slice(-4)}
                    </span>

                    {showJudgeVotes && (
                      <span
                        className="quest-details__judge-vote"
                        data-vote={vote}
                      >
                        {voteLabel}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>

            <dl className="quest-details__totals">
              <div>
                <dt>Ставка</dt>
                <dd>{stakeLabel}</dd>
              </div>
            </dl>

            {isVotingOpen && (
              <div className="quest-details__share">
                <button
                  className="quest-details__copy-button"
                  type="button"
                  onClick={handleCopyQuestLink}
                >
                  Скопировать ссылку для судей
                </button>

                {copyStatus === "copied" && (
                  <p role="status">Ссылка скопирована.</p>
                )}

                {copyStatus === "error" && (
                  <p role="alert">
                    Не удалось скопировать ссылку. Её можно взять из адресной
                    строки.
                  </p>
                )}
              </div>
            )}
          </section>

          <section className="quest-details__deadlines">
            <h3>Сроки</h3>

            <ol className="quest-details__timeline" role="list">
              {/* отметка создания показывается, когда дата есть в записи */}
              {createdAt !== undefined && (
                <li>
                  <span>Создан</span>
                  <strong>{formatTimelineDate(createdAt)}</strong>
                </li>
              )}

              <li>
                <span>Дедлайн</span>
                <strong>{formatTimelineDate(quest.deadline)}</strong>
              </li>

              <li>
                <span>Голосование до</span>
                <strong>{formatTimelineDate(votingDeadline)}</strong>
              </li>
            </ol>

            {(canFinalize ||
              isFinalizing ||
              questFinalized ||
              finalizeError) && (
              <div className="quest-details__finalize">
                {canFinalize && (
                  <button
                    type="button"
                    disabled={isFinalizing}
                    onClick={() => finalizeQuest(questId)}
                  >
                    Завершить квест
                  </button>
                )}

                {isFinalizing && <p role="status">Ждём блок</p>}
                {questFinalized && <p role="status">Квест завершён.</p>}
                {finalizeError && <p role="alert">{finalizeError.message}</p>}
              </div>
            )}
          </section>
        </div>
      </article>
    </section>
  );
}
