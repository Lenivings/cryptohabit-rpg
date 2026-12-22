import { formatUnits } from "viem";
import { questCategoryLabels, questStatuses, type Quest } from "../types/quest";
import { Button, StatusBadge, questTitleTransitionName } from "./ui";
import "../styles/judge-panel.css";

type QuestCardProps = {
  id: bigint;
  quest: Quest;
  now: bigint | undefined;
};

export default function QuestCard({ id, quest, now }: QuestCardProps) {
  const questHref = `#quest/${id}`;

  // итоговый статус определяет подпись голосования и сообщение о ставке
  const isFailed = quest.status === questStatuses.Failed;
  const isExpired = quest.status === questStatuses.Expired;

  // кнопка отправки пруфа доступна в активном квесте до дедлайна по времени блока
  const canSendProof =
    quest.status === questStatuses.Active &&
    now !== undefined &&
    now < quest.deadline;

  let actionLabel = "Открыть квест";

  if (canSendProof) {
    actionLabel = "Отправить пруф";
  }

  if (quest.status === questStatuses.ProofSubmitted) {
    actionLabel = "Смотреть голоса";
  }

  // секунды из контракта переводятся в миллисекунды для отображения даты
  const deadline = new Date(Number(quest.deadline) * 1000);
  const deadlineDate = deadline.toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
  });
  const deadlineTime = deadline.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });

  // для большинства нужно больше половины голосов назначенных судей
  const judgeCount = quest.judges.length;
  const votesFor = Number(quest.votesFor);
  const votesAgainst = Number(quest.votesAgainst);
  const totalVotes = votesFor + votesAgainst;
  const majority = Math.floor(judgeCount / 2) + 1;

  // после завершения вместо порога выводится итог голосования
  let voteResult = `нужно ${majority}`;

  if (quest.status === questStatuses.Completed) {
    voteResult = "большинство «за»";
  } else if (isExpired) {
    voteResult = "большинства нет";
  } else if (isFailed) {
    voteResult =
      votesAgainst >= majority
        ? "большинство «против»"
        : quest.proofURI
          ? "без большинства"
          : "пруф не отправлен";
  }

  return (
    <article className="judge-card quest-board__card">
      <div className="judge-card__top">
        <span className="judge-card__sphere">
          {questCategoryLabels[quest.category]}
        </span>
        {/* подпись и цвет плашки StatusBadge выбирает по статусу сам */}
        <StatusBadge status={quest.status} />
      </div>

      {/* общее имя с заголовком страницы квеста: при переходе заголовок
          перелетает из карточки на страницу (withViewTransition) */}
      <h2
        className="judge-card__title"
        style={{ viewTransitionName: questTitleTransitionName(id) }}
      >
        <a href={questHref}>{quest.description}</a>
      </h2>

      <dl className="judge-card__stats">
        <div>
          <dt>Ставка</dt>
          <dd data-tone="gold">{formatUnits(quest.stake, 18)} GOLD</dd>
        </div>

        <div>
          <dt>Дедлайн</dt>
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
            // сначала показываются голоса за, затем против, остальные квадраты пустые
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

        <span>
          {totalVotes} из {judgeCount} · {voteResult}
        </span>
      </div>

      {isExpired && (
        <p className="judge-card__note">Судьи не успели, ставка возвращена</p>
      )}

      {isFailed ? (
        <p className="judge-card__note quest-board__note--failed">
          Ставка ушла в казну гильдии
        </p>
      ) : (
        // кнопка-ссылка на страницу квеста: циан, if можно отправить пруф
        <Button
          href={questHref}
          variant={canSendProof ? "primary" : "secondary"}
          fullWidth
        >
          {actionLabel}
        </Button>
      )}
    </article>
  );
}
