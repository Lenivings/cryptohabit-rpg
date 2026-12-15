# cryptohabit-rpg [![CI](https://github.com/Lenivings/cryptohabit-rpg/actions/workflows/ci.yml/badge.svg)](https://github.com/Lenivings/cryptohabit-rpg/actions/workflows/ci.yml)
RPG-гильдия привычек на смарт-контрактах

## Дизайн

![CryptoHabitRPG](docs/screens/cover.png)

- [Figma: макеты](https://www.figma.com/design/MbM8RUy3zKwxGvB4Ci0iKx/CryptoHabitRPG---UI?node-id=1-6&t=eU8rumakPKcpEAed-1) 
- [Кликабельный прототип](https://www.figma.com/design/MbM8RUy3zKwxGvB4Ci0iKx/CryptoHabitRPG---UI?node-id=1-5&t=ZfcYtPhj1iHKPWkQ-1)
- [Кликабельный просмотр логики](https://www.figma.com/proto/MbM8RUy3zKwxGvB4Ci0iKx/CryptoHabitRPG---UI?node-id=347-1586&p=f&viewport=103%2C19%2C0.05&t=77hutX9Rnk6eW8ng-1&scaling=min-zoom&content-scaling=fixed&starting-point-node-id=347%3A2102&show-proto-sidebar=1&page-id=1%3A6): доска → создание → квест → судейство → лут → инвентарь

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
