# cryptohabit-rpg
RPG-гильдия привычек на смарт-контрактах
[![CI](https://github.com/Lenivings/cryptohabit-rpg/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Lenivings/cryptohabit-rpg/actions/workflows/ci.yml)

## Дизайн

![CryptoHabitRPG](docs/screens/cover.png)

[Figma: макеты](https://www.figma.com/design/MbM8RUy3zKwxGvB4Ci0iKx/CryptoHabitRPG---UI?node-id=1-6&t=eU8rumakPKcpEAed-1) · [Кликабельный прототип](https://www.figma.com/design/MbM8RUy3zKwxGvB4Ci0iKx/CryptoHabitRPG---UI?node-id=1-5&t=ZfcYtPhj1iHKPWkQ-1)

| Доска квестов | Создание квеста |
|---|---|
| ![](docs/screens/board.png) | ![](docs/screens/create-quest.png) |
| **Страница квеста** | **Судейство** |
| ![](docs/screens/quest.png) | ![](docs/screens/judging.png) |
| **Голосование судьи** | **Профиль** |
| ![](docs/screens/vote-modal.png) | ![](docs/screens/profile.png) |
| **Инвентарь** | |
| ![](docs/screens/inventory.png) | |


## Сферы квестов

Сферы квестов определены в `IQuestManager.Category`.

Порядок элементов в перечислении является фиксированным
и не должен быть изменен без согласования с командой,
поскольку числовые значения элементов используются в
смарт-контрактах и во фронтенде.

| Индекс | Сфера | Описание |
|---|---|---|
| 0 | Sport | Спорт |
| 1 | Study | Учёба |
| 2 | Code | Код |
| 3 | Routine | Режим |
| 4 | Focus | Фокус |

Сферы квестов не включают `Any` (Любая).
Сфера `Any` зарезервирована для NFT-объектов.
