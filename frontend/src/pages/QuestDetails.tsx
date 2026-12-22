import { useState, type FormEvent, type MouseEvent } from "react";
import { formatUnits, isAddressEqual } from "viem";
import { useAccount, useBlock } from "wagmi";
import QuestLoot from "../components/QuestLoot";
import QuestProgressResult from "../components/QuestProgressResult";
import {
  AngledBanner,
  CountUp,
  HazardTape,
  StatusBadge,
} from "../components/ui";
import { canFinalizeQuest, useFinalizeQuest } from "../hooks/useFinalizeQuest";
import { useQuestProgressResult } from "../hooks/useQuestProgressResult";
import {
  useQuest,
  useQuestRewardAmounts,
  useQuestTimeline,
} from "../hooks/useQuests";
import { useSubmitProof } from "../hooks/useSubmitProof";
import { useQuestRewardPreview } from "../hooks/useStats";
import { questCategoryLabels, questStatuses } from "../types/quest";
import "../styles/quest-details.css";

type QuestDetailsProps = {
  questId: bigint;
  onBackToBoard: () => void;
  // кнопка «В инвентарь» в конце анимации нового предмета
  onOpenInventory?: () => void;
};

const webProofPrefix = /^https?:\/\//i;

// превью показывается для прямых ссылок http и https на изображения
function getProofImageURL(proofURI: string) {
  if (!webProofPrefix.test(proofURI)) return null;

  try {
    const url = new URL(proofURI);

    // расширение берется из пути без параметров ссылки
    return /\.(?:png|jpe?g|webp|gif|avif)$/i.test(url.pathname)
      ? url.href
      : null;
  } catch {
    return null;
  }
}

const judgeVoteLabels = {
  for: "За",
  against: "Против",
  waiting: "Ждём",
  missed: "Не голосовал",
} as const;

// остаток до дедлайна переводится из секунд в часы, минуты и секунды
function formatDeadlineCountdown(secondsLeft: bigint) {
  // часы считаются целиком, поэтому после суток отсчет может показать 24:00:00
  const hours = secondsLeft / 3_600n;
  const minutes = (secondsLeft % 3_600n) / 60n;
  const seconds = secondsLeft % 60n;

  // каждая часть дополняется нулем, если в ней одна цифра
  return [hours, minutes, seconds]
    .map((part) => part.toString().padStart(2, "0"))
    .join(":");
}

// остаток до конца голосования отображается в днях, часах, минутах и секундах
function formatVotingCountdown(secondsLeft: bigint) {
  const days = secondsLeft / 86_400n;
  const hours = (secondsLeft % 86_400n) / 3_600n;
  const minutes = (secondsLeft % 3_600n) / 60n;
  const seconds = secondsLeft % 60n;

  // время выводится в формате ЧЧ:ММ:СС с ведущими нулями
  const clock = [hours, minutes, seconds]
    .map((part) => part.toString().padStart(2, "0"))
    .join(":");

  return days > 0n ? `${days} Д ${clock}` : clock;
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
  onOpenInventory,
}: QuestDetailsProps) {
  const { address, chainId } = useAccount();

  // сроки сравниваются со временем последнего блока выбранной сети
  const { data: latestBlock, isError: hasBlockError } = useBlock({
    chainId,
    watch: chainId !== undefined,
    query: { enabled: chainId !== undefined },
  });

  const now = latestBlock?.timestamp;
  const { data: entry, isPending, isError } = useQuest(questId);
  const { data: timeline } = useQuestTimeline(questId, entry?.quest.proofURI);
  const { successReturn, judgeReward } = useQuestRewardAmounts(
    entry?.quest.stake,
  );
  const { data: progressResult } = useQuestProgressResult(questId);

  const {
    mutate: submitProof,
    isPending: isSubmittingProof,
    data: proofResult,
    phase: proofPhase,
    error: proofError,
    reset: resetProof,
  } = useSubmitProof();

  const {
    mutate: finalizeQuest,
    isPending: isFinalizing,
    data: finalizeResult,
    phase: finalizePhase,
    error: finalizeError,
  } = useFinalizeQuest();

  const [proofDraft, setProofDraft] = useState("");

  // при ошибке загрузки запоминается адрес картинки для показа заглушки
  const [failedProofImage, setFailedProofImage] = useState<string | null>(null);

  const [validationError, setValidationError] = useState("");
  const [copyStatus, setCopyStatus] = useState<"copied" | "error" | null>(null);

  // прогноз берется для автора до дедлайна пруфа или до конца голосования
  const previewPlayer =
    entry &&
    now !== undefined &&
    ((entry.quest.status === questStatuses.Active &&
      now < entry.quest.deadline) ||
      (entry.quest.status === questStatuses.ProofSubmitted &&
        now < entry.votingDeadline))
      ? entry.quest.player
      : undefined;

  const rewardPreview = useQuestRewardPreview(previewPlayer);
  const rewards = rewardPreview.data;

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
        {/* выпавший предмет и кнопка «Открыть предмет» (LootReveal) */}
        {progressResult.successful && (
          <QuestLoot
            questId={questId}
            quest={progressResult.quest.description}
            stats={{
              xp: Number(
                progressResult.stats.newXP - progressResult.stats.oldXP,
              ),
              hp: Number(
                progressResult.stats.newHP - progressResult.stats.oldHP,
              ),
              levelFrom: Number(progressResult.stats.oldLevel),
              levelTo: Number(progressResult.stats.newLevel),
            }}
            onOpenInventory={onOpenInventory}
          />
        )}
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

  if (now === undefined) {
    return (
      <section className="quest-details" aria-label="Страница квеста">
        {backLink}
        {hasBlockError ? (
          <p role="alert">Не удалось загрузить время сети.</p>
        ) : (
          <p role="status">Загружаем время сети…</p>
        )}
      </section>
    );
  }

  const { quest, votingDeadline, judgeVotes } = entry;

  // даты создания и отправки пруфа берутся из блоков с событиями контракта
  const createdAt = timeline?.createdAt;
  const proofSubmittedAt = timeline?.proofSubmittedAt;

  // сумма ставки форматируется один раз для плашки и карточки судей
  const stakeLabel = `${formatUnits(quest.stake, 18)} GOLD`;

  // пока правила выплат загружаются, вместо суммы показывается прочерк
  const successReturnLabel =
    successReturn === undefined
      ? "-"
      : `${formatUnits(successReturn, 18)} GOLD`;

  // большинство считается от числа назначенных судей
  const judgesCount = quest.judges.length;
  const majority = Math.floor(judgesCount / 2) + 1;
  const votesCast = quest.votesFor + quest.votesAgainst;

  const showJudgeVotes =
    (quest.status === questStatuses.Active || Boolean(quest.proofURI)) &&
    (judgeVotes !== undefined || votesCast === 0n);

  // кликабельными становятся только ссылки http и https
  const hasWebProof = webProofPrefix.test(quest.proofURI);

  const proofImageURL = getProofImageURL(quest.proofURI);

  // ошибка одной картинки не мешает показать пруф с другим адресом
  const visibleProofImage =
    proofImageURL !== failedProofImage ? proofImageURL : null;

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

  const isCompleted = quest.status === questStatuses.Completed;

  const isFailed = quest.status === questStatuses.Failed;
  const isFailedWithoutProof = isFailed && !quest.proofURI;

  // голосование считается закрытым, если пруф был отправлен и квест получил итоговый статус
  const hasClosedVoting = Boolean(quest.proofURI) && (isCompleted || isFailed);

  // итог проверяется по количеству голосов и порогу для назначенных судей
  const hasWinningMajority = isCompleted && quest.votesFor >= BigInt(majority);

  // для провала по голосам проверяется тот же порог большинства, что и для успеха
  const hasLosingMajority = isFailed && quest.votesAgainst >= BigInt(majority);

  const proofDeadlinePassed = now >= quest.deadline;

  // этап подачи пруфа идет, пока квест активен и дедлайн еще не наступил
  const isProofPeriodOpen = isActive && !proofDeadlinePassed;

  // просрочка без пруфа начинается в момент окончания срока подачи
  const isProofExpired = isActive && proofDeadlinePassed && !quest.proofURI;

  // карточка пруфа скрывается при просрочке без доказательства и после закрытия такого квеста
  const hideProofPanel = isProofExpired || isFailedWithoutProof;

  // завершение доступно любому подключенному кошельку, если выполнены условия
  const canFinalize = canFinalizeQuest(entry, now);

  // голосование просрочено, если квест еще открыт и его можно завершить без большинства
  const isVotingExpired =
    quest.status === questStatuses.ProofSubmitted && canFinalize;

  // ничья уже записана в статусе квеста
  const isDraw = quest.status === questStatuses.Expired;

  // при ничьей опыт и здоровье игрока не меняются, поэтому изменение для обоих показателей равно нулю
  const drawStatChange = 0n;

  // срок голосования истек, и судьи не набрали большинство
  const votingEndedWithoutMajority = isVotingExpired || isDraw;

  // при закрытии голосования без большинства награда равна нулю, в остальных случаях используется расчет по контракту
  const displayedJudgeReward = votingEndedWithoutMajority ? 0n : judgeReward;
  const judgeRewardLabel =
    displayedJudgeReward === undefined
      ? "-"
      : `${formatUnits(displayedJudgeReward, 18)} GOLD`;

  // оба просроченных состояния используют один блок с кнопкой завершения
  const showExpiredNotice = isProofExpired || isVotingExpired;

  // для закрытого квеста показывается итог голосования или причина его отсутствия
  let voteCountHint = `нужно ${majority}`;

  if (hasWinningMajority) {
    voteCountHint = "большинство проголосовали «За»";
  } else if (hasLosingMajority) {
    voteCountHint = "большинство проголосовали «Против»";
  } else if (isProofExpired || isFailedWithoutProof) {
    voteCountHint = "пруф не отправлен";
  } else if (votingEndedWithoutMajority) {
    voteCountHint = "большинства нет";
  } else if (isProofPeriodOpen) {
    voteCountHint = "голосование после пруфа";
  }

  const isVotingOpen =
    quest.status === questStatuses.ProofSubmitted && now < votingDeadline;

  // форма доступна только автору активного квеста до дедлайна
  const canSubmitProof = isAuthor && isProofPeriodOpen;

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

    if (
      !canSubmitProof ||
      isSubmittingProof ||
      proofResult?.status === "unconfirmed"
    ) {
      return;
    }

    resetProof();
    setValidationError("");

    const proofURI = proofDraft.trim();

    if (!proofURI) {
      setValidationError("Введи ссылку на доказательство.");
      return;
    }

    // после проверки ссылки запрос сразу открывается в настоящем кошельке
    submitProof({ questId, proofURI });
  }

  // кнопка показывается после дедлайна, а результат остается виден после обновления квеста
  const finalizeControls =
    canFinalize || isFinalizing || finalizeResult || finalizeError ? (
      <div className="quest-details__finalize">
        {canFinalize && (
          <button
            type="button"
            disabled={isFinalizing || finalizeResult?.status === "unconfirmed"}
            onClick={() => finalizeQuest(questId)}
          >
            Завершить квест
          </button>
        )}

        {finalizePhase === "wallet" && (
          <p role="status">Подтверди завершение в кошельке.</p>
        )}
        {finalizePhase === "block" && <p role="status">Ждём блок…</p>}
        {finalizeResult?.status === "finalized" && (
          <p role="status">Квест завершён.</p>
        )}
        {finalizeResult?.status === "cancelled" && (
          <p role="status">Отменено</p>
        )}
        {finalizeResult?.status === "unconfirmed" && (
          <p role="status">
            Сеть пока не вернула результат транзакции. Хеш:{" "}
            {finalizeResult.hash}
          </p>
        )}
        {finalizeError && <p role="alert">{finalizeError.message}</p>}
      </div>
    ) : null;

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
            {/* подпись и цвет статуса StatusBadge выбирает сам */}
            <StatusBadge status={quest.status} />
          </div>

          <div className="quest-details__title-line">
            <h1 id="quest-details-title">{quest.description}</h1>
            {/* ставка - золотая скошенная плашка, у ничьей лавандовая */}
            <AngledBanner
              className="quest-details__stake"
              tone={isDraw ? "draw" : "gold"}
            >
              {stakeLabel}
            </AngledBanner>
          </div>
        </header>

        {/* лента «осторожно»: жёлтая, если дедлайн или голосование прошли
            и квест провален; лавандовая у ничьей */}
        {(showExpiredNotice || isFailed) && (
          // при провале лента один раз вздрагивает
          <HazardTape className="quest-details__hazard" shake={isFailed} />
        )}
        {isDraw && <HazardTape className="quest-details__hazard" tone="draw" />}

        {isProofPeriodOpen && (
          <p className="quest-details__deadline-countdown" role="timer">
            ДЕДЛАЙН ЧЕРЕЗ {formatDeadlineCountdown(quest.deadline - now)}
          </p>
        )}

        {isVotingOpen && (
          <p className="quest-details__voting-countdown" role="timer">
            ГОЛОСОВАНИЕ ЕЩЁ {formatVotingCountdown(votingDeadline - now)}
          </p>
        )}

        {showExpiredNotice && (
          <div className="quest-details__expired">
            <p className="quest-details__deadline-countdown">
              {isVotingExpired
                ? "ГОЛОСОВАНИЕ ЗАКОНЧИЛОСЬ БЕЗ БОЛЬШИНСТВА"
                : "ДЕДЛАЙН ПРОШЁЛ · ПРУФА НЕТ"}
            </p>

            <p className="quest-details__expired-text">
              {isVotingExpired ? (
                <>
                  Судьи не набрали {majority} одинаковых голоса. Квест закроется
                  ничьей: ставка вернётся игроку, его XP и HP не изменятся.
                  Судьи, которые не проголосовали, потеряют XP.
                </>
              ) : (
                "Квест можно закрыть: он станет «Провален», ставка уйдёт в казну. Закрыть может любой."
              )}
            </p>

            {finalizeControls}
          </div>
        )}

        {isDraw && (
          <section
            className="quest-details__draw-summary"
            aria-labelledby="quest-draw-title"
          >
            <h2 id="quest-draw-title">Ничья · судьи не успели</h2>

            <p>
              Судьи не набрали большинства до{" "}
              {formatTimelineDate(votingDeadline)}.{" "}
              <strong>
                Ставка {stakeLabel} вернулась {isAuthor ? "тебе" : "игроку"}
              </strong>
              , XP и HP не изменились, предмет не выпадает.
            </p>

            {/* при ничьей возвращается вся ставка, а опыт и здоровье игрока не меняются */}
            <dl className="quest-details__draw-stats">
              <div>
                <dt>Вернулось</dt>
                <dd data-tone="gold">+{stakeLabel}</dd>
              </div>

              <div>
                <dt>XP</dt>
                <dd>±{drawStatChange.toString()}</dd>
              </div>

              <div>
                <dt>HP</dt>
                <dd>±{drawStatChange.toString()}</dd>
              </div>
            </dl>
          </section>
        )}

        {(isCompleted || isFailed) && (
          <section
            className="quest-details__outcome-summary"
            data-outcome={isFailed ? "failure" : "success"}
            aria-label={
              isFailed ? "Итог проваленного квеста" : "Итог выполненного квеста"
            }
          >
            {/* заголовок итога - скошенный баннер: маджента или красный */}
            <h2>
              <AngledBanner tone={isFailed ? "danger" : "magenta"}>
                {isFailed ? "Квест провален" : "Квест выполнен!"}
              </AngledBanner>
            </h2>

            <div className="quest-details__outcome-row">
              <dl>
                <div>
                  <dt>{isFailed ? "В казну гильдии" : "Вернулось"}</dt>
                  {/* при провале списывается ставка из записи квеста, а при успехе возвращается ставка с бонусом */}
                  <dd data-tone={isFailed ? "danger" : "gold"}>
                    {/* сумма набегает от 0 (CountUp); при провале - красный минус */}
                    {isFailed ? (
                      <CountUp
                        value={Number(formatUnits(quest.stake, 18))}
                        prefix="−"
                        suffix=" GOLD"
                      />
                    ) : successReturn === undefined ? (
                      "-"
                    ) : (
                      <CountUp
                        value={Number(formatUnits(successReturn, 18))}
                        prefix="+"
                        suffix=" GOLD"
                      />
                    )}
                  </dd>
                </div>

                {/* когда доступно событие StatsChanged, изменения опыта и здоровья показаны в отдельном блоке результата */}
                <div>
                  <dt>Опыт</dt>
                  <dd data-tone={isFailed ? "danger" : "xp"}>-</dd>
                </div>

                <div>
                  <dt>Здоровье</dt>
                  <dd data-tone={isFailed ? "danger" : "hp"}>-</dd>
                </div>
              </dl>

              {/* выпавший предмет и кнопка «Открыть предмет» (LootReveal) */}
              {isCompleted && (
                <QuestLoot
                  questId={questId}
                  quest={quest.description}
                  onOpenInventory={onOpenInventory}
                />
              )}

              {isFailed && (
                <a className="quest-details__new-quest" href="#quest/new">
                  Новый квест
                </a>
              )}
            </div>
          </section>
        )}

        <div
          className="quest-details__layout"
          data-layout={hideProofPanel ? "expired" : undefined}
        >
          <section className="quest-details__proof" hidden={hideProofPanel}>
            <h3>{canSubmitProof ? "Отправить пруф" : "Пруф"}</h3>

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
              !canSubmitProof && <p>Доказательство ещё не отправлено.</p>
            )}

            {(hasClosedVoting || isVotingOpen || votingEndedWithoutMajority) &&
              quest.proofURI && (
                <div
                  className="quest-details__proof-preview"
                  data-kind={visibleProofImage ? "image" : undefined}
                >
                  {visibleProofImage ? (
                    <img
                      src={visibleProofImage}
                      alt="Изображение пруфа квеста"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={() => setFailedProofImage(visibleProofImage)}
                    />
                  ) : (
                    "Скриншот / картинка пруфа"
                  )}
                </div>
              )}

            {proofSubmittedDate && proofSubmittedAt !== undefined && (
              <p className="quest-details__proof-submitted-at">
                Отправлен{" "}
                <time dateTime={proofSubmittedDate.toISOString()}>
                  {formatTimelineDate(proofSubmittedAt)}
                </time>
              </p>
            )}

            {canSubmitProof && (
              <form
                className="quest-details__proof-form"
                onSubmit={handleProofSubmit}
              >
                <div className="quest-details__proof-field">
                  <label htmlFor="quest-proof-uri">Ссылка на пруф</label>
                  <input
                    className="quest-details__proof-control"
                    id="quest-proof-uri"
                    name="proofURI"
                    inputMode="url"
                    value={proofDraft}
                    onChange={(event) => setProofDraft(event.target.value)}
                    placeholder="https://..."
                    aria-describedby="quest-proof-hint"
                    disabled={
                      isSubmittingProof || proofResult?.status === "unconfirmed"
                    }
                  />
                  <p
                    className="quest-details__proof-hint"
                    id="quest-proof-hint"
                  >
                    Фото, репозиторий, трекер. Отправить можно один раз и только
                    до дедлайна
                  </p>
                </div>

                <button
                  className="quest-details__proof-submit"
                  type="submit"
                  disabled={
                    isSubmittingProof || proofResult?.status === "unconfirmed"
                  }
                >
                  Отправить пруф
                </button>
              </form>
            )}

            {isAuthor &&
              isActive &&
              proofDeadlinePassed &&
              !validationError && <p>Срок подачи доказательства истёк.</p>}

            {proofPhase === "wallet" && (
              <p role="status">Подтверди отправку в кошельке.</p>
            )}
            {proofPhase === "block" && <p role="status">Ждём блок…</p>}
            {proofResult?.status === "submitted" && (
              <p role="status">Доказательство отправлено.</p>
            )}
            {proofResult?.status === "cancelled" && (
              <p role="status">Отменено</p>
            )}
            {proofResult?.status === "unconfirmed" && (
              <p role="status">
                Сеть пока не вернула результат транзакции. Хеш:{" "}
                {proofResult.hash}
              </p>
            )}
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
                {votesCast.toString()} из {judgesCount} · {voteCountHint}
              </p>
            </div>

            {/* в списке адреса сокращаются, полный адрес доступен при наведении */}
            <ul role="list">
              {quest.judges.map((judge) => {
                // после окончания голосования пустой голос отмечается как пропущенный
                const vote =
                  judgeVotes?.[judge] ??
                  (votingEndedWithoutMajority ? "missed" : "waiting");
                // после закрытия голосования судья без голоса больше не ожидает решения
                const voteLabel =
                  hasClosedVoting && vote === "waiting"
                    ? "Не голосовал"
                    : isDraw && vote === "missed"
                      ? "Пропустил"
                      : judgeVoteLabels[vote];

                return (
                  <li
                    key={judge}
                    title={judge}
                    data-vote={showJudgeVotes ? vote : undefined}
                    aria-label={
                      showJudgeVotes ? `${judge}, ${voteLabel}` : judge
                    }
                  >
                    <span>
                      {judge.slice(0, 6)}…{judge.slice(-4)}
                    </span>

                    {showJudgeVotes && (
                      <span className="quest-details__judge-vote-group">
                        {/* при ничьей знак штрафа выводится рядом с плашкой пропущенного голоса */}
                        {isDraw && vote === "missed" && (
                          <span className="quest-details__judge-penalty">
                            −XP
                          </span>
                        )}

                        <span
                          className="quest-details__judge-vote"
                          data-vote={vote}
                        >
                          {voteLabel}
                        </span>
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

              {/* награда рассчитывается по правилам контракта для одного судьи, а подпись зависит от стороны большинства */}
              {(hasWinningMajority || hasLosingMajority) && (
                <div>
                  <dt>
                    {hasWinningMajority ? "Судьям «За»" : "Судьям «Против»"}
                  </dt>
                  <dd>
                    {judgeReward === undefined ? "-" : `по ${judgeRewardLabel}`}
                  </dd>
                </div>
              )}

              {(isProofPeriodOpen || isVotingOpen) && (
                <div>
                  <dt>Успех: вернётся</dt>
                  <dd data-tone="success">{successReturnLabel}</dd>
                </div>
              )}

              {(isProofPeriodOpen || isVotingOpen || isProofExpired) && (
                <div>
                  <dt>Провал: в казну</dt>
                  <dd data-tone="danger">−{stakeLabel}</dd>
                </div>
              )}

              {votingEndedWithoutMajority && (
                <div>
                  <dt>{isDraw ? "Возвращено игроку" : "Вернётся игроку"}</dt>
                  <dd data-tone="gold">{stakeLabel}</dd>
                </div>
              )}

              {(isVotingOpen || votingEndedWithoutMajority) && (
                <div>
                  <dt>
                    {votingEndedWithoutMajority
                      ? "Награда судьям"
                      : "Награда судье"}
                  </dt>
                  <dd>{judgeRewardLabel}</dd>
                </div>
              )}
              {votingEndedWithoutMajority &&
                votesCast < BigInt(judgesCount) && (
                  <div>
                    <dt>{isDraw ? "Штраф молчавшему" : "Молчавшему судье"}</dt>
                    <dd data-tone="danger">−XP</dd>
                  </div>
                )}
            </dl>

            {(isProofPeriodOpen || isVotingOpen) && (
              <section
                className="quest-details__reward-preview"
                aria-labelledby="quest-reward-preview-title"
              >
                <h4 id="quest-reward-preview-title">Опыт и здоровье</h4>

                {rewards ? (
                  <dl>
                    <div>
                      <dt>Если успех</dt>
                      <dd data-tone="success">
                        +{rewards.rewardXP.toString()} XP ·{" "}
                        {rewards.rewardHP > 0n ? "+" : ""}
                        {rewards.rewardHP.toString()} HP
                      </dd>
                    </div>

                    <div>
                      <dt>Если провал</dt>
                      <dd data-tone="danger">
                        {rewards.penaltyXP > 0n ? "−" : ""}
                        {rewards.penaltyXP.toString()} XP ·{" "}
                        {rewards.penaltyHP > 0n ? "−" : ""}
                        {rewards.penaltyHP.toString()} HP
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p role="status">
                    {rewardPreview.isLoading
                      ? "Загружаем прогноз…"
                      : "Прогноз пока недоступен."}
                  </p>
                )}
              </section>
            )}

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

              <li aria-current={isProofPeriodOpen ? "step" : undefined}>
                <span>Дедлайн</span>
                <strong>{formatTimelineDate(quest.deadline)}</strong>
              </li>

              <li
                data-stage={
                  // закрытое голосование отмечается как пройденное, а при провале без пруфа голосование не начиналось
                  isDraw
                    ? "draw"
                    : hasClosedVoting || isVotingExpired
                      ? "passed"
                      : isProofPeriodOpen ||
                          isProofExpired ||
                          isFailedWithoutProof
                        ? "upcoming"
                        : undefined
                }
              >
                <span>Голосование до</span>
                <strong>{formatTimelineDate(votingDeadline)}</strong>
              </li>
            </ol>

            {!showExpiredNotice && finalizeControls}
          </section>
        </div>
      </article>
    </section>
  );
}
