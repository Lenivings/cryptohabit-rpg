//SPDX-License-Identifier: MIT
pragma solidity ^0.8.39;

import {IQuestManager} from "./IQuestManager.sol";

///@title Интерфейс системы наград гильдии
///@notice Управляет выдачей предметов и прогрессом персонажа.
interface IGuildRewards {

    //события

    ///@notice При выдаче игроку предмета за выполненный квест.
    ///@param player Адрес игрока.
    ///@param itemId Идентификатор предмета.
    ///@param questId Идентификатор квеста.
    event ItemAwarded(
        address indexed player,
        uint256 indexed itemId,
        uint256 indexed questId
    );

    ///@notice При изменении характеристик персонажа.
    ///@param player Адрес игрока.
    ///@param oldXP Опыт до изменения.
    ///@param newXP Опыт после изменения.
    ///@param oldHP Здоровье до изменения.
    ///@param newHP Здоровье после изменения.
    ///@param oldLevel Уровень до изменения.
    ///@param newLevel Уровень после изменения.
    event StatsChanged(
        address indexed player,
        uint256 oldXP,
        uint256 newXP,
        uint256 oldHP,
        uint256 newHP,
        uint256 oldLevel,
        uint256 newLevel
    );

    //функции награды и штрафа

    ///@notice Выдаёт предмет и начисляет опыт за успешный квест.
    ///@dev Вызывает только QuestManager. Восстанавливает 10 HP.
    ///@param player Адрес игрока.
    ///@param questId Идентификатор квеста.
    ///@param category Сфера выполненного квеста.
    function rewardPlayer(
        address player,
        uint256 questId,
        IQuestManager.Category category
    ) external;

    ///@notice Уменьшает опыт и здоровье за проваленный квест.
    ///@dev Вызывает только QuestManager. Списывает до 20 HP.
    ///@param player Адрес игрока.
    function penalizePlayer(
        address player
    ) external;

    ///@notice Уменьшает опыт судьи за отсутствие голоса.
    ///@dev Вызывает только QuestManager. Списывает 25% от штрафа за провал.
    function penalizeJudge(
        address judge
    ) external;

    //получение характеристик персонажа

    ///@notice Возвращает текущие характеристики игрока.
    ///@dev Доступна для чтения любому пользователю.
    ///@param player Адрес игрока.
    ///@return xp Текущее количество опыта.
    ///@return level Текущий уровень персонажа.
    ///@return hp Текущее здоровье персонажа.
    function getStats(
        address player
    ) external view returns (
        uint256 xp,
        uint256 level,
        uint256 hp
    );

    ///@notice Возвращает потенциальную награду и штраф за квест.
    ///@dev Награда зависит от текущего уровня и HP игрока до лечения.
    ///@dev Штраф зависит только от текущего уровня игрока.
    ///@param player Адрес игрока.
    ///@return rewardXP Количество XP за успешное выполнение квеста.
    ///@return penaltyXP Количество XP, списываемое при провале.
    function previewRewards(
        address player
    ) external view returns (
        uint256 rewardXP,
        uint256 penaltyXP
    );
}