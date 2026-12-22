import { useState } from "react";
import { useAccount, useBlock } from "wagmi";
import { formatUnits, parseUnits } from "viem";
import { questCategoryLabels, questStatuses } from "../types/quest";
import VoteDialog from "../components/VoteDialog";
import {
  formatQuestCountdown,
  useQuestCountdown,
  useQuests,
  type QuestWithVotingDeadline,
} from "../hooks/useQuests";
import "../styles/judge-panel.css";
import { GlitchTitle } from "../components/ui";

type JudgeFilter = "waiting" | "voted" | "closed";

// выбранный квест привязан к текущему кошельку и сети
type ActiveVote = {
  questId: bigint;
  scope: string;
};

// карточка получает время и признак уже поданного голоса
type JudgingQuestProps = QuestWithVotingDeadline & {
  now: bigint;
  elapsedSeconds: bigint;
  hasVoted: boolean;
  onOpenVote: () => void;
};

// награда считается от ставки в минимальных единицах GOLD
function getJudgeReward(stake: bigint) {
  // судья получает 10 процентов ставки, но не меньше 3 GOLD
  const reward = stake / 10n;
  const minReward = parseUnits("3", 18);

  return reward < minReward ? minReward : reward;
}

// статус определяет подпись и цвет плашки на карточке
const judgeCardStatuses = {
  [questStatuses.Active]: { label: "Активен", tone: "active" },
  [questStatuses.ProofSubmitted]: { label: "Голосование", tone: "voting" },
  [questStatuses.Completed]: { label: "Выполнен", tone: "completed" },
  [questStatuses.Failed]: { label: "Провален", tone: "failed" },
  [questStatuses.Expired]: { label: "Ничья", tone: "draw" },
} as const;

function JudgingQuest({
  id,
  quest,
  votingDeadline,
  now,
  elapsedSeconds,
  hasVoted,
  onOpenVote,
}: JudgingQuestProps) {
  const isVoting = quest.status === questStatuses.ProofSubmitted;
  const deadlinePassed = now >= votingDeadline;

  // у просроченного голосования своя подпись на карточке
  const status =
    isVoting && deadlinePassed
      ? { label: "Срок истёк", tone: "expired" }
      : judgeCardStatuses[quest.status];

  // кнопка доступна до дедлайна, пока судья еще не проголосовал
  const voteDisabled = !isVoting || deadlinePassed || hasVoted;

  const judgeCount = quest.judges.length;
  const votesFor = Number(quest.votesFor);
  const votesAgainst = Number(quest.votesAgainst);
  const totalVotes = votesFor + votesAgainst;
  const majorityVotes = Math.floor(judgeCount / 2) + 1;

  // до дедлайна показывается порог большинства, после закрытия - итог
  const voteCount = `${totalVotes} из ${judgeCount}`;
  let voteSummary = `${voteCount} · нужно ${majorityVotes}`;

  if (!isVoting || deadlinePassed) {
    let result = "без большинства";

    if (votesFor >= majorityVotes) {
      result = "большинство «за»";
    } else if (votesAgainst >= majorityVotes) {
      result = "большинство «против»";
    }

    voteSummary = `${voteCount} · ${result}`;
  }

  // в карточке судьи показывается срок голосования
  const deadline = new Date(Number(votingDeadline) * 1000);
  const deadlineDate = deadline.toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
  });
  const deadlineTime = deadline.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });

  function handleOpenVote() {
    if (voteDisabled) return;

    onOpenVote();
  }

  return (
    <article className="judge-card">
      <div className="judge-card__top">
        <span className="judge-card__sphere">
          {questCategoryLabels[quest.category]}
        </span>
        <span className="judge-card__badge" data-tone={status.tone}>
          {status.label}
        </span>
      </div>

      <h2 className="judge-card__title">
        <a href={`#quest/${id}`}>{quest.description}</a>
      </h2>

      <dl className="judge-card__stats">
        <div>
          <dt>Ставка</dt>
          <dd data-tone="gold">{formatUnits(quest.stake, 18)} GOLD</dd>
        </div>

        <div>
          <dt>Голос до</dt>
          <dd>
            {deadlineDate} · {deadlineTime}
          </dd>
        </div>

        <div>
          <dt>Судьи</dt>
          <dd>{judgeCount}</dd>
        </div>
      </dl>

      <div className="judge-card__votes">
        <span
          className="judge-card__vote-dots"
          role="img"
          aria-label={`Голосов за: ${votesFor}, против: ${votesAgainst}`}
          title={`За: ${votesFor}, против: ${votesAgainst}`}
        >
          {quest.judges.map((judge, index) => {
            // каждому судье соответствует один квадрат
            let tone = "empty";

            if (index < votesFor) {
              tone = "for";
            } else if (index < totalVotes) {
              tone = "against";
            }

            return (
              <span key={judge} className="judge-card__dot" data-tone={tone} />
            );
          })}
        </span>

        <span>{voteSummary}</span>
      </div>

      {!voteDisabled && (
        <p className="judge-card__vote-warning">
          <span aria-hidden="true">⚠</span> Не проголосуешь, потеряешь XP
          <span className="judge-card__vote-countdown">
            Осталось{" "}
            {formatQuestCountdown(votingDeadline - now - elapsedSeconds)}
          </span>
        </p>
      )}

      {isVoting && !deadlinePassed && (
        <button
          className="judge-card__button"
          type="button"
          disabled={voteDisabled}
          onClick={handleOpenVote}
        >
          Проголосовать
        </button>
      )}

      {hasVoted && <p className="judge-card__note">Голос учтён.</p>}
    </article>
  );
}

type JudgePanelProps = {
  onGoToBoard: () => void;
};

export default function JudgePanel({ onGoToBoard }: JudgePanelProps) {
  const { address, chainId } = useAccount();

  // срок голосования проверяется по времени последнего блока выбранной сети
  const { data: latestBlock, isError: hasBlockError } = useBlock({
    chainId,
    watch: Boolean(address && chainId !== undefined),
    query: { enabled: Boolean(address && chainId !== undefined) },
  });
  const now = latestBlock?.timestamp;
  const elapsedSeconds = useQuestCountdown(now, chainId);

  // загружаются квесты, где подключенный кошелек назначен судьей
  const { data: quests = [], isPending, isError } = useQuests("judge");

  // при открытии страницы выбраны квесты, которые ждут голоса
  const [filter, setFilter] = useState<JudgeFilter>("waiting");
  const [activeVote, setActiveVote] = useState<ActiveVote | null>(null);

  const judgeAddress = address?.toLowerCase();
  const scope = `${chainId}:${judgeAddress}`;

  // голос текущего судьи ищется по адресу без учета регистра
  const judgingQuests = quests.map((entry) => {
    const judgeVote = Object.entries(entry.judgeVotes ?? {}).find(
      ([voter]) => voter.toLowerCase() === judgeAddress,
    )?.[1];

    return {
      ...entry,
      judgeVote,
      hasVoted: judgeVote !== undefined,
    };
  });

  // статистика считается по всем назначенным квестам до применения фильтра
  const votedQuests = judgingQuests.filter(({ hasVoted }) => hasVoted);

  // из поданных голосов отбираются совпадения с большинством в закрытых квестах
  const questsWithMajority = votedQuests.filter(({ quest, judgeVote }) => {
    const isClosed =
      quest.status === questStatuses.Completed ||
      quest.status === questStatuses.Failed;

    // открытое голосование еще не учитывается в статистике большинства
    if (!isClosed) return false;

    // для большинства нужно больше половины голосов назначенных судей
    const majority = BigInt(Math.floor(quest.judges.length / 2) + 1);

    return (
      (judgeVote === "for" && quest.votesFor >= majority) ||
      (judgeVote === "against" && quest.votesAgainst >= majority)
    );
  });

  // один список используется для числа совпадений и суммы наград
  const votesWithMajority = questsWithMajority.length;

  // в сумму входят награды только за квесты, где голос совпал с большинством
  const earnedGold = questsWithMajority.reduce(
    (total, { quest }) => total + getJudgeReward(quest.stake),
    0n,
  );

  // в ожидании остаются открытые квесты без голоса текущего судьи
  const waitingQuests = judgingQuests.filter(
    ({ quest, votingDeadline, hasVoted }) =>
      quest.status === questStatuses.ProofSubmitted &&
      now !== undefined &&
      now < votingDeadline &&
      !hasVoted,
  );

  // сюда входят завершенные квесты и голосования с истекшим сроком
  const closedQuests = judgingQuests.filter(
    ({ quest, votingDeadline }) =>
      quest.status === questStatuses.Completed ||
      quest.status === questStatuses.Failed ||
      quest.status === questStatuses.Expired ||
      (quest.status === questStatuses.ProofSubmitted &&
        now !== undefined &&
        now >= votingDeadline),
  );

  const filteredQuests = {
    waiting: waitingQuests,
    voted: votedQuests,
    closed: closedQuests,
  }[filter];

  // у новых квестов id больше, сортируется копия списка
  const visibleQuests = [...filteredQuests].sort((first, second) => {
    if (first.id === second.id) return 0;
    return first.id > second.id ? -1 : 1;
  });

  // текст пустого списка зависит от выбранного фильтра
  const emptyMessage = {
    waiting: "Никто не ждёт твоего голоса :<",
    voted: "Здесь пока нет твоих голосов :<",
    closed: "Закрытых квестов пока нет :<",
  }[filter];

  // квест для окна ищется в полном списке, чтобы после голоса показать результат
  const activeQuest =
    activeVote?.scope === scope
      ? judgingQuests.find(({ id }) => id === activeVote.questId)
      : undefined;

  return (
    <section className="judge-panel">
      <header className="judge-panel__heading">
        <GlitchTitle className="judge-panel__title">Судейство</GlitchTitle>
        <p className="judge-panel__intro">
          Квесты, где тебя выбрали судьёй. Голосуй по пруфу, голос изменить
          нельзя.
        </p>
      </header>

      <dl className="judge-panel__stats">
        <div className="judge-panel__stat">
          <dt>Заработано</dt>
          <dd data-tone="gold">{formatUnits(earnedGold, 18)} GOLD</dd>
        </div>

        <div className="judge-panel__stat">
          <dt>Голосов</dt>
          <dd>{votedQuests.length}</dd>
        </div>

        <div className="judge-panel__stat">
          <dt>С большинством</dt>
          <dd data-tone="acid">
            {votesWithMajority} из {votedQuests.length}
          </dd>
        </div>
      </dl>

      <div
        className="judge-panel__filters"
        role="group"
        aria-label="Фильтр квестов"
      >
        <button
          className="judge-panel__filter"
          type="button"
          aria-pressed={filter === "waiting"}
          onClick={() => setFilter("waiting")}
        >
          Ждут голоса · {waitingQuests.length}
        </button>

        <button
          className="judge-panel__filter"
          type="button"
          aria-pressed={filter === "voted"}
          onClick={() => setFilter("voted")}
        >
          Проголосовал(а)
        </button>

        <button
          className="judge-panel__filter"
          type="button"
          aria-pressed={filter === "closed"}
          onClick={() => setFilter("closed")}
        >
          Закрытые
        </button>
      </div>

      {!address && <p>Подключи кошелёк, чтобы увидеть назначенные квесты.</p>}
      {address && isPending && <p>Загружаем квесты...</p>}
      {address && isError && <p>Не удалось загрузить квесты.</p>}
      {address && !isPending && !isError && now === undefined && (
        <p>
          {hasBlockError
            ? "Не удалось получить время сети."
            : "Загружаем время сети..."}
        </p>
      )}

      {address &&
        !isPending &&
        !isError &&
        now !== undefined &&
        visibleQuests.length === 0 && (
          <div className="judge-panel__empty">
            <span className="judge-panel__empty-icon" aria-hidden="true">
              ?
            </span>

            <h2 className="judge-panel__empty-title">{emptyMessage}</h2>

            {filter === "waiting" && (
              <p className="judge-panel__empty-text">
                Когда игрок выберет тебя судьёй и отправит пруф, квест появится
                здесь. Судьи, которые голосуют с большинством, получают 10%
                ставки.
              </p>
            )}

            <button
              className="judge-panel__empty-button"
              type="button"
              onClick={onGoToBoard}
            >
              На доску квестов
            </button>
          </div>
        )}

      {now !== undefined && visibleQuests.length > 0 && (
        <div className="judge-panel__grid">
          {visibleQuests.map((entry) => (
            <JudgingQuest
              key={`${scope}:${entry.id}`}
              {...entry}
              now={now}
              elapsedSeconds={elapsedSeconds}
              onOpenVote={() => setActiveVote({ questId: entry.id, scope })}
            />
          ))}
        </div>
      )}

      {now !== undefined && activeQuest && (
        <VoteDialog
          key={`${scope}:${activeQuest.id}`}
          entry={activeQuest}
          judgeRewardGold={formatUnits(
            getJudgeReward(activeQuest.quest.stake),
            18,
          )}
          now={now}
          hasVoted={activeQuest.hasVoted}
          onClose={() => setActiveVote(null)}
        />
      )}
    </section>
  );
}
