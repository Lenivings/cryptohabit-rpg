import { ConnectButton } from '@rainbow-me/rainbowkit'
import { useState } from 'react'
import { useAccount } from 'wagmi'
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
  const { isConnected, chain } = useAccount()
  const [activePage, setActivePage] = useState<(typeof pages)[number]>(pages[0])
  const Page = activePage.Component

  // выбранная страница открывается на поддерживаемой сети
  let content = <p>Подключи кошелёк, чтобы вступить в гильдию</p>

  if (isConnected) {
    content = chain ? <Page /> : <p>Выбери Sepolia или Hardhat, чтобы открыть разделы</p>
  }

  return (
    <>
      <header>
        <p>CryptoHabitRPG</p>
        <ConnectButton
          label="Подключить кошелёк"
          accountStatus="address"
          showBalance={false}
        />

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

      <main>{content}</main>
    </>
  )
}
