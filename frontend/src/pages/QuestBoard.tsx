import CreateQuestForm from "../components/CreateQuestForm";
import QuestCard from "../components/QuestCard";
import { useQuests } from "../hooks/useQuests";
import { useStats } from "../hooks/useStats";

export default function QuestBoard() {
  // квесты и статистика подключенного игрока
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

      {/* форма передает данные в хук создания квеста */}
      <CreateQuestForm />

      {/* пустой список показывается после успешной загрузки */}
      {isPending && <p>Загружаем квесты...</p>}
      {isError && <p>Не удалось загрузить квесты.</p>}
      {!isPending && !isError && quests.length === 0 && (
        <p>У тебя пока нет квестов.</p>
      )}

      {/* на доске показываются квесты подключенного игрока */}
      {quests.map(({ id, quest }) => (
        <QuestCard key={id.toString()} quest={quest} />
      ))}
    </section>
  );
}
