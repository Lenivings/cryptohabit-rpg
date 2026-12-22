import { useEffect, useState } from "react";
import QuestCard from "../components/QuestCard";
import { Button, Chip, GlitchTitle } from "../components/ui";
import { useQuests } from "../hooks/useQuests";
import { questStatuses, type QuestStatus } from "../types/quest";
import "../styles/quest-board.css";

type QuestFilter = {
  label: string;
  statuses: readonly QuestStatus[];
};

// пустой список статусов показывает все квесты
const allQuestsFilter: QuestFilter = { label: "Все", statuses: [] };

const questFilters: readonly QuestFilter[] = [
  allQuestsFilter,
  { label: "Активные", statuses: [questStatuses.Active] },
  { label: "Голосование", statuses: [questStatuses.ProofSubmitted] },
  {
    label: "Завершённые",
    // ничья закрывает квест, поэтому он тоже попадает в завершенные
    statuses: [
      questStatuses.Completed,
      questStatuses.Failed,
      questStatuses.Expired,
    ],
  },
];

// время в карточках сравнивается с дедлайном в секундах
function getCurrentTime() {
  return BigInt(Math.floor(Date.now() / 1000));
}

export default function QuestBoard() {
  // на доске выводятся квесты подключенного игрока
  const { data: quests = [], isPending, isError } = useQuests("player");

  // при открытии доски выбран фильтр «Все»
  const [selectedFilter, setSelectedFilter] = useState(allQuestsFilter);
  const [now, setNow] = useState(getCurrentTime);

  // по истечении дедлайна карточка предлагает открыть квест
  useEffect(() => {
    const timer = window.setInterval(() => setNow(getCurrentTime()), 1000);

    return () => window.clearInterval(timer);
  }, []);

  // фильтр меняет только список на экране
  const visibleQuests =
    selectedFilter.statuses.length === 0
      ? quests
      : quests.filter(({ quest }) =>
          selectedFilter.statuses.includes(quest.status),
        );

  // пустые состояния определяются после успешной загрузки
  const isLoaded = !isPending && !isError;
  const showEmptyBoard = isLoaded && quests.length === 0;
  const showEmptyFilter =
    isLoaded && quests.length > 0 && visibleQuests.length === 0;

  // обе кнопки открывают отдельный экран создания квеста
  function openCreateQuest() {
    window.location.hash = "quest/new";
  }

  return (
    <section className="quest-board">
      <div className="quest-board__title-row">
        <GlitchTitle className="quest-board__title">Доска квестов</GlitchTitle>
        <Button onClick={openCreateQuest}>+ Новый квест</Button>
      </div>

      <div
        className="quest-board__filters"
        role="radiogroup"
        aria-label="Фильтр квестов по статусу"
      >
        {/* фильтры - чипы-радио: выбран всегда ровно один */}
        {questFilters.map((filter) => (
          <Chip
            key={filter.label}
            name="quest-board-filter"
            checked={filter === selectedFilter}
            onChange={() => setSelectedFilter(filter)}
          >
            {filter.label}
          </Chip>
        ))}
      </div>

      {isPending && <p>Загружаем квесты...</p>}
      {isError && <p>Не удалось загрузить квесты.</p>}

      {(showEmptyBoard || showEmptyFilter) && (
        <div className="judge-panel__empty">
          <span className="judge-panel__empty-icon" aria-hidden="true">
            ?
          </span>

          <h2 className="judge-panel__empty-title">
            {showEmptyBoard
              ? "У тебя пока нет квестов :<"
              : "Квестов с таким статусом пока нет :<"}
          </h2>

          {showEmptyBoard && (
            <p className="judge-panel__empty-text">
              Выбери цель, задай дедлайн и назначь судей.
            </p>
          )}

          <Button
            variant="secondary"
            onClick={
              showEmptyBoard
                ? openCreateQuest
                : () => setSelectedFilter(allQuestsFilter)
            }
          >
            {showEmptyBoard ? "Создать квест" : "Показать все квесты"}
          </Button>
        </div>
      )}

      {visibleQuests.length > 0 && (
        <div className="quest-board__grid">
          {visibleQuests.map(({ id, quest }) => (
            <QuestCard key={id.toString()} id={id} quest={quest} now={now} />
          ))}
        </div>
      )}
    </section>
  );
}
