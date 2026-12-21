import type { MouseEvent } from "react";
import CreateQuestForm from "../components/CreateQuestForm";
import "../styles/create-quest.css";

type CreateQuestProps = {
  onBackToBoard?: () => void;
};

export default function CreateQuest({ onBackToBoard }: CreateQuestProps) {
  function handleBackClick(event: MouseEvent<HTMLAnchorElement>) {
    if (
      !onBackToBoard ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }

    // обычный клик использует переход на доску из App
    event.preventDefault();
    onBackToBoard();
  }

  return (
    <section className="create-quest" aria-labelledby="create-quest-title">
      <a className="create-quest__back" href="#list" onClick={handleBackClick}>
        <span aria-hidden="true">←</span> Доска квестов
      </a>

      <h1 className="create-quest__title" id="create-quest-title">
        Новый квест
      </h1>

      <CreateQuestForm />
    </section>
  );
}
