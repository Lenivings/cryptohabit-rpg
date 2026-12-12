import { useState } from 'react'
import QuestBoard from './pages/QuestBoard'
import JudgePanel from './pages/JudgePanel'
import Profile from './pages/Profile'
import Inventory from './pages/Inventory'

// страницы и подписи кнопок в меню
const pages = [
  { label: 'Квесты', Component: QuestBoard },
  { label: 'Судейство', Component: JudgePanel },
  { label: 'Профиль', Component: Profile },
  { label: 'Инвентарь', Component: Inventory },
] as const

export default function App() {
  // выбранный раздел из списка pages, по умолчанию первый
  const [activePage, setActivePage] = useState<(typeof pages)[number]>(pages[0])
  const Page = activePage.Component

  return (
    <>
      <header>
        <p>CryptoHabitRPG</p>
        <nav aria-label="Разделы проекта">
          {/* нажатие меняет раздел, aria-pressed отмечает выбранную кнопку */}
          {pages.map((page) => (
            <button
              key={page.label}
              type="button"
              aria-pressed={page === activePage}
              onClick={() => setActivePage(page)}
            >
              {page.label}
            </button>
          ))}
        </nav>
      </header>

      <main>
        <Page />
      </main>
    </>
  )
}
