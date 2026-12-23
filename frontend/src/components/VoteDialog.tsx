import { useEffect, useRef, useState } from "react";
import type { QuestWithVotingDeadline } from "../hooks/useQuests";
import { useVote } from "../hooks/useVote";
import { questCategoryLabels, questStatuses } from "../types/quest";
import "../styles/vote-dialog.css";
import "../styles/vote-modal.css";
import { getProofImageURL, getWebProofURL } from "../utils/proof";

// панель передает квест, текущее время и признак уже поданного голоса
type VoteDialogProps = {
  entry: QuestWithVotingDeadline;
  // сумма награды передается из панели уже в единицах GOLD
  judgeRewardGold: string;
  now: bigint;
  hasVoted: boolean;
  onClose: () => void;
};

// состояние окна передается в CSS через атрибут data-state
type VotePhase = "wallet" | "pending" | "accepted" | "rejected" | "unconfirmed";

// подпись и цвет плашки зависят от текущего статуса квеста
const voteStatusBadges = {
  [questStatuses.Active]: { label: "Активен", tone: "active" },
  [questStatuses.ProofSubmitted]: { label: "Голосование", tone: "voting" },
  [questStatuses.Completed]: { label: "Выполнен", tone: "completed" },
  [questStatuses.Failed]: { label: "Провален", tone: "failed" },
  [questStatuses.Expired]: { label: "Ничья", tone: "draw" },
} as const;

export default function VoteDialog({
  entry,
  judgeRewardGold,
  now,
  hasVoted,
  onClose,
}: VoteDialogProps) {
  const { id, quest, votingDeadline } = entry;
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [failedProofImage, setFailedProofImage] = useState<string | null>(null);

  // true означает голос за, false - против, null - выбор еще не сделан
  const [selectedVote, setSelectedVote] = useState<boolean | null>(null);

  const {
    mutate: vote,
    reset,
    isPending,
    isError,
    error: voteError,
    data: voteResult,
    phase: transactionPhase,
    transactionHash,
    transactionUrl,
  } = useVote();

  // ссылка доступна в сети с обозревателем, в Hardhat остается копируемый хеш
  const [copyResult, setCopyResult] = useState<{
    hash: string;
    status: "copied" | "failed";
  } | null>(null);

  // результат копирования относится только к хешу текущей транзакции
  const copyStatus =
    copyResult?.hash === transactionHash ? copyResult?.status : undefined;

  const shortTransactionHash = transactionHash
    ? `${transactionHash.slice(0, 6)}…${transactionHash.slice(-4)}`
    : "";

  async function copyTransactionHash() {
    if (!transactionHash) return;

    try {
      await navigator.clipboard.writeText(transactionHash);
      setCopyResult({ hash: transactionHash, status: "copied" });
    } catch {
      setCopyResult({ hash: transactionHash, status: "failed" });
    }
  }

  const transactionReference = transactionHash ? (
    transactionUrl ? (
      <a
        className="vote-dialog__transaction"
        href={transactionUrl}
        target="_blank"
        rel="noreferrer"
        title={transactionHash}
      >
        tx {shortTransactionHash} ↗
      </a>
    ) : (
      <>
        <button
          className="vote-dialog__transaction"
          type="button"
          title="Скопировать полный хеш"
          aria-label="Скопировать хеш транзакции"
          onClick={() => void copyTransactionHash()}
        >
          {copyStatus === "copied"
            ? "Хеш скопирован"
            : `tx ${shortTransactionHash}`}
        </button>

        {copyStatus === "failed" && (
          <code className="vote-dialog__transaction-fallback">
            {transactionHash}
          </code>
        )}
      </>
    )
  ) : null;

  // нативное окно открывается после появления в DOM и закрывается при удалении
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    dialog.showModal();

    return () => {
      dialog.close();
    };
  }, []);

  // после начала отправки экран следует состоянию транзакции
  // фаза wallet используется и для подтверждения выбора, и для ожидания кошелька
  let phase: VotePhase | undefined;

  if (isPending) {
    phase = transactionPhase === "block" ? "pending" : "wallet";
  } else if (voteResult?.status === "accepted") {
    phase = "accepted";
  } else if (voteResult?.status === "unconfirmed") {
    phase = "unconfirmed";
  } else if (voteResult?.status === "cancelled" || isError) {
    phase = "rejected";
  } else if (selectedVote !== null) {
    phase = "wallet";
  }

  const statusBadge = voteStatusBadges[quest.status];

  // голосование открывается после подачи доказательства
  const isVoting = quest.status === questStatuses.ProofSubmitted;

  // в момент наступления дедлайна голосование уже закрыто
  const deadlinePassed = now >= votingDeadline;

  // учитываются статус квеста, срок и уже поданный голос
  const canVote =
    isVoting &&
    !deadlinePassed &&
    !hasVoted &&
    !isPending &&
    phase !== "accepted" &&
    phase !== "unconfirmed";

  // вариант можно выбрать при открытии окна и после неудачной попытки
  const canChooseVote =
    canVote && (phase === undefined || phase === "rejected");

  // число поданных голосов складывается из голосов за и против
  const judgeCount = quest.judges.length;
  const votesFor = Number(quest.votesFor);
  const votesAgainst = Number(quest.votesAgainst);
  const totalVotes = votesFor + votesAgainst;

  // для большинства нужно больше половины голосов назначенных судей
  const majorityVotes = Math.floor(judgeCount / 2) + 1;

  // пока ни одна сторона не набрала нужное число голосов, большинства нет
  let majorityVote: "за" | "против" | null = null;

  if (votesFor >= majorityVotes) {
    majorityVote = "за";
  } else if (votesAgainst >= majorityVotes) {
    majorityVote = "против";
  }

  // награда показывается только после завершения квеста
  const isQuestClosed =
    quest.status === questStatuses.Completed ||
    quest.status === questStatuses.Failed;

  // сторона принятого голоса сравнивается с итоговым большинством
  const matchedMajority =
    isQuestClosed &&
    selectedVote !== null &&
    majorityVote === (selectedVote ? "за" : "против");

  // срок переводится из секунд в миллисекунды для Date
  const votingEndsAt = new Date(Number(votingDeadline) * 1000);
  const votingDate = votingEndsAt.toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
  });
  const votingTime = votingEndsAt.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });

  const proofURL = getWebProofURL(quest.proofURI);
  const proofImageURL = getProofImageURL(quest.proofURI);

  // после ошибки загрузки поле превью скрывается, а ссылка остается
  const visibleProofImage =
    proofImageURL !== failedProofImage ? proofImageURL : null;

  function chooseVote(support: boolean) {
    if (!canChooseVote) return;

    // перед новым выбором сбрасывается состояние предыдущей попытки
    if (phase === "rejected") {
      reset();
    }

    setSelectedVote(support);
  }

  function confirmVote() {
    // после подтверждения выбора на странице запрос передается в кошелек
    if (!canVote || phase !== "wallet" || selectedVote === null) return;

    // окно использует время браузера, окончательный срок проверяется контрактом по времени блока
    const currentTime = BigInt(Math.floor(Date.now() / 1000));
    if (currentTime >= votingDeadline) return;

    vote({ questId: id, support: selectedVote });
  }

  return (
    <dialog
      ref={dialogRef}
      className="vote-dialog"
      aria-labelledby="vote-dialog-title"
      data-state={voteResult?.status === "cancelled" ? "cancelled" : phase}
      onCancel={(event) => {
        // Escape закрывает окно по тем же правилам, что и крестик
        event.preventDefault();
        if (!isPending) onClose();
      }}
    >
      <div className="vote-dialog__header">
        <div className="vote-dialog__tags">
          <span className="vote-dialog__sphere">
            {questCategoryLabels[quest.category]}
          </span>

          <span className="vote-dialog__badge" data-tone={statusBadge.tone}>
            {statusBadge.label}
          </span>
        </div>

        <button
          className="vote-dialog__close"
          type="button"
          aria-label="Закрыть окно голосования"
          disabled={isPending}
          onClick={onClose}
        >
          ×
        </button>
      </div>

      <h2 id="vote-dialog-title" className="vote-dialog__title">
        {quest.description}
      </h2>

      {quest.proofURI && (
        <div className="vote-dialog__proof">
          {proofURL ? (
            <a
              className="vote-dialog__proof-url"
              href={proofURL.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              Открыть пруф
            </a>
          ) : (
            <p className="vote-dialog__proof-url">{quest.proofURI}</p>
          )}

          {visibleProofImage && (
            <div className="vote-dialog__proof-preview">
              <img
                src={visibleProofImage}
                alt="Изображение пруфа квеста"
                referrerPolicy="no-referrer"
                onError={() => setFailedProofImage(visibleProofImage)}
              />
            </div>
          )}
        </div>
      )}

      <div className="vote-dialog__votes">
        <span
          className="vote-dialog__vote-dots"
          role="img"
          aria-label={`Голосов за: ${votesFor}, против: ${votesAgainst}`}
          title={`За: ${votesFor}, против: ${votesAgainst}`}
        >
          {quest.judges.map((judge, index) => {
            // каждому судье соответствует один квадрат
            // сначала идут голоса за, затем против, остальные места пустые
            let tone = "empty";

            if (index < votesFor) {
              tone = "for";
            } else if (index < totalVotes) {
              tone = "against";
            }

            return (
              <span
                key={judge}
                className="vote-dialog__vote-dot"
                data-tone={tone}
              />
            );
          })}
        </span>

        <span>
          {totalVotes} из {judgeCount} ·{" "}
          {phase === "accepted" && majorityVote
            ? `большинство проголосовало «${majorityVote}»`
            : `нужно ${majorityVotes} · голос до ${votingDate} · ${votingTime}`}
        </span>
      </div>

      <div
        className="vote-dialog__vote-options"
        role="group"
        aria-labelledby="vote-dialog-options-label"
      >
        <p id="vote-dialog-options-label" className="vote-dialog__vote-label">
          Твой голос
        </p>

        <div className="vote-dialog__vote-buttons">
          <button
            className="vote-dialog__choice"
            data-tone="for"
            data-selected={selectedVote === true}
            type="button"
            disabled={!canChooseVote}
            onClick={() => chooseVote(true)}
          >
            <span className="vote-dialog__choice-icon" aria-hidden="true">
              ✓
            </span>
            За
          </button>

          <button
            className="vote-dialog__choice"
            data-tone="against"
            data-selected={selectedVote === false}
            type="button"
            disabled={!canChooseVote}
            onClick={() => chooseVote(false)}
          >
            <span className="vote-dialog__choice-icon" aria-hidden="true">
              ×
            </span>
            Против
          </button>
        </div>
      </div>

      {phase === undefined && (
        <p className="vote-dialog__warning">
          Голос нельзя изменить. Совпадёшь с большинством — получишь{" "}
          {judgeRewardGold} GOLD из казны гильдии.
        </p>
      )}

      {phase === "wallet" && (
        <div className="vote-dialog__status">
          <p className="vote-dialog__status-title" role="status">
            {isPending ? "Подтверди в кошельке" : "Подтверди выбор"}
          </p>

          <p className="vote-dialog__status-text">
            {isPending
              ? "Запрос отправлен в кошелёк."
              : `Ты выбрала голос «${selectedVote ? "За" : "Против"}».`}
          </p>

          {!isPending && (
            <div className="vote-dialog__status-actions">
              <button
                className="vote-dialog__status-action"
                data-variant="primary"
                type="button"
                disabled={!canVote}
                onClick={confirmVote}
              >
                Подтвердить
              </button>
              <button
                className="vote-dialog__status-action"
                type="button"
                onClick={() => setSelectedVote(null)}
              >
                Изменить выбор
              </button>
            </div>
          )}
        </div>
      )}

      {phase === "pending" && (
        <div className="vote-dialog__status" role="status">
          <p className="vote-dialog__status-title">
            <span className="vote-dialog__pending-icon" aria-hidden="true" />
            Голос отправляется…
          </p>

          <div className="vote-dialog__progress" aria-hidden="true">
            <div className="vote-dialog__progress-fill" />
          </div>

          <p className="vote-dialog__status-text">Ждём подтверждения сети.</p>
          {transactionReference}
        </div>
      )}

      {phase === "accepted" && (
        <div className="vote-dialog__accepted">
          <p className="vote-dialog__accepted-banner" role="status">
            Голос принят!
          </p>

          <div className="vote-dialog__status">
            <p className="vote-dialog__status-title">
              Твой голос:{" "}
              <span
                className="vote-dialog__accepted-choice"
                data-tone={selectedVote ? "for" : "against"}
              >
                {selectedVote ? "ЗА" : "ПРОТИВ"}
              </span>
            </p>

            <p className="vote-dialog__status-text">
              Теперь {totalVotes} из {judgeCount}
              {isQuestClosed && majorityVote ? (
                <>
                  {" · "}большинство проголосовало «{majorityVote}» (
                  {majorityVote === "за" ? votesFor : votesAgainst}).
                </>
              ) : (
                "."
              )}
              {quest.status === questStatuses.Completed && " Квест засчитан."}
              {quest.status === questStatuses.Failed && " Квест провален."}
              {isVoting && " Голосование по квесту продолжается."}
              {matchedMajority && (
                <>
                  {" "}
                  Ты совпал(а) с большинством:{" "}
                  <strong className="vote-dialog__reward">
                    +{judgeRewardGold} GOLD
                  </strong>
                  .
                </>
              )}
            </p>
            {transactionReference}
          </div>

          <button
            className="vote-dialog__status-action vote-dialog__done"
            data-variant="primary"
            type="button"
            onClick={onClose}
          >
            Готово
          </button>
        </div>
      )}

      {phase === "rejected" && (
        <div
          className="vote-dialog__status"
          role={voteResult?.status === "cancelled" ? "status" : "alert"}
        >
          <p className="vote-dialog__status-title">
            {voteResult?.status === "cancelled"
              ? "Отменено"
              : "Голос не отправлен"}
          </p>

          {isError && (
            <p className="vote-dialog__status-text">
              {voteError?.message ?? "Не удалось отправить голос."}
            </p>
          )}
          {canChooseVote && (
            <p className="vote-dialog__status-text">Выбери голос ещё раз.</p>
          )}
        </div>
      )}

      {voteResult?.status === "unconfirmed" && (
        <div className="vote-dialog__status" role="status">
          Сеть пока не вернула результат голосования. Хеш: {voteResult.hash}
        </div>
      )}

      {hasVoted && phase !== "accepted" && (
        <p role="status">Голос уже учтен.</p>
      )}
      {deadlinePassed && <p>Срок голосования истек.</p>}
    </dialog>
  );
}
