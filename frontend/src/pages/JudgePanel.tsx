import { useState } from "react";
import QuestCard from "../components/QuestCard";
import { useQuests } from "../hooks/useQuests";
import { useVote } from "../hooks/useVote";
import { questStatuses, type QuestEntry } from "../types/quest";

// срок голосования приходит из хука вместе с квестом
type JudgingQuestProps = QuestEntry & {
  votingDeadline: bigint;
};

function JudgingQuest({ id, quest, votingDeadline }: JudgingQuestProps) {
  const { mutate: vote, isPending, isSuccess, isError } = useVote();
  const [deadlinePassed, setDeadlinePassed] = useState(false);

  const votingEndsAt = new Date(Number(votingDeadline) * 1000).toLocaleString(
    "ru-RU",
  );

  // голосование доступно после отправки пруфа
  const isVoting = quest.status === questStatuses.ProofSubmitted;

  // кнопки блокируются во время отправки, после успеха и по истечении срока
  const voteDisabled = isPending || isSuccess || deadlinePassed;

  // кликабельными становятся только ссылки http и https
  const hasWebProof = /^https?:\/\//i.test(quest.proofURI);

  function handleVote(support: boolean) {
    // проверяем дедлайн перед отправкой, даже если страница давно открыта
    const now = BigInt(Math.floor(Date.now() / 1000));

    if (now >= votingDeadline) {
      setDeadlinePassed(true);
      return;
    }

    vote({ questId: id, support });
  }

  return (
    <QuestCard quest={quest}>
      {/* судья может открыть ту же страницу квеста по его id */}
      <p>
        <a href={`#quest/${id}`}>Открыть квест</a>
      </p>

      {quest.proofURI && (
        <p>
          {hasWebProof ? (
            <a href={quest.proofURI} target="_blank" rel="noreferrer">
              Открыть доказательство
            </a>
          ) : (
            <>Доказательство: {quest.proofURI}</>
          )}
        </p>
      )}

      {isVoting && (
        <>
          <p>Голосование до: {votingEndsAt}</p>

          <button
            type="button"
            disabled={voteDisabled}
            onClick={() => handleVote(true)}
          >
            Подтвердить
          </button>
          <button
            type="button"
            disabled={voteDisabled}
            onClick={() => handleVote(false)}
          >
            Отклонить
          </button>

          {isPending && <p role="status">Отправляем голос...</p>}
          {isSuccess && <p role="status">Голос отправлен.</p>}
          {isError && (
            <p role="alert">Не удалось отправить голос. Попробуй ещё раз.</p>
          )}
          {deadlinePassed && <p role="status">Срок голосования истёк.</p>}
        </>
      )}
    </QuestCard>
  );
}

export default function JudgePanel() {
  // хук выбирает квесты, назначенные подключенному кошельку
  const { data: quests = [], isPending, isError } = useQuests("judge");

  return (
    <section>
      <h1>Панель судьи</h1>

      {isPending && <p>Загружаем квесты...</p>}
      {isError && <p>Не удалось загрузить квесты.</p>}
      {!isPending && !isError && quests.length === 0 && (
        <p>Тебе пока не назначили квесты для проверки.</p>
      )}

      {/* у каждой карточки свое состояние отправки голоса */}
      {quests.map((entry) => (
        <JudgingQuest key={entry.id.toString()} {...entry} />
      ))}
    </section>
  );
}
