import CreateQuestForm from "../components/CreateQuestForm";
import QuestCard from "../components/QuestCard";
import { useQuests } from "../hooks/useQuests";
import { useStats } from "../hooks/useStats";

export default function QuestBoard() {
  // доска получает квесты и статистику подключенного игрока
  const { data: quests = [], isPending, isError } = useQuests("player");
  const { data: stats } = useStats();

  return (
    <section>
      <h1>Доска квестов</h1>

      {stats && (
        <p>
          Опыт: {stats.xp.toString()} XP, уровень: {stats.level.toString()},
          здоровье: {stats.hp.toString()} HP
        </p>
      )}

      <CreateQuestForm />

      {/* сообщение о пустой доске показывается после успешной загрузки */}
      {isPending && <p>Загружаем квесты...</p>}
      {isError && <p>Не удалось загрузить квесты.</p>}
      {!isPending && !isError && quests.length === 0 && (
        <p>У тебя пока нет квестов.</p>
      )}

      {quests.map(({ id, quest }) => (
        <QuestCard key={id.toString()} quest={quest}>
          {/* id в ссылке определяет, какой квест откроется */}
          <p>
            <a href={`#quest/${id}`}>Открыть квест</a>
          </p>
        </QuestCard>
      ))}
    </section>
  );
}
