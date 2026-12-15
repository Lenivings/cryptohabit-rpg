// SPDX-License-Identifier: MIT
pragma solidity ^0.8.39;

import {ERC1155} from "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

import {IGuildRewards} from "./interfaces/IGuildRewards.sol";
import {IQuestManager} from "./interfaces/IQuestManager.sol";

import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

///@title Система наград гильдии
///@notice Управление игровыми предметами и прогрессом персонажа.
contract GuildRewards is ERC1155, AccessControl, IGuildRewards {

    //роли доступа

    ///@notice Роль контракта управления квестами.
    bytes32 public constant QUEST_MANAGER_ROLE =
        keccak256("QUEST_MANAGER_ROLE");

    //адрес контракта управления квестами
    address public questManager;

    //адрес создателя контракта
    address public immutable deployer;

    //характеристики персонажа

    uint256 public constant MAX_HP = 100;

    struct PlayerStats {
        uint256 xp;
        uint256 lostHP;
    }

    mapping(address => PlayerStats) private playerStats;

    ///@notice Изменение базового адреса метаданных.
    event BaseURIUpdated(string newBaseURI);

    ///@notice Создаёт контракт игровых наград.
    ///@param baseURI Базовый адрес метаданных предметов.
    constructor(string memory baseURI) ERC1155(baseURI) {
        _validateBaseURI(baseURI);
        deployer = msg.sender;
    }

    ///@notice Назначает контракт управления квестами.
    ///@dev Вызывается создателем контракта только один раз.
    ///@param manager Адрес развёрнутого QuestManager.
    function setQuestManager(address manager) external {
        require(msg.sender == deployer, "Only deployer");
        require(questManager == address(0), "Already configured");
        require(manager.code.length > 0, "Invalid contract");

        questManager = manager;

        _grantRole(QUEST_MANAGER_ROLE, manager);
    }

    ///@notice Выпускает один игровой предмет и передаёт его игроку.
    ///@param player Адрес игрока.
    ///@param itemId Идентификатор предмета.
    ///@param questId Идентификатор выполненного квеста.
    function _awardItem(
        address player,
        uint256 itemId,
        uint256 questId
    ) internal {
        _mint(player, itemId, 1, "");

        emit ItemAwarded(player, itemId, questId);
    }

    ///@notice Выдаёт игроку награду за выполненный квест.
    ///@dev Доступна только QuestManager.
    ///@param player Адрес игрока.
    ///@param questId Идентификатор квеста.
    ///@param category Сфера квеста.
    function rewardPlayer(
        address player,
        uint256 questId,
        IQuestManager.Category category
    ) external override onlyRole(QUEST_MANAGER_ROLE) {

        //TODO #31: выбор предмета по редкости и сфере
        uint256 itemId = 1;

        //TODO #32: начисление XP и восстановление HP

        _awardItem(player, itemId, questId);
    }

    ///@notice Применяет штраф за проваленный квест.
    ///@dev Доступна только QuestManager.
    ///@param player Адрес игрока.
    function penalizePlayer(
        address player
    ) external override onlyRole(QUEST_MANAGER_ROLE) {
        //TODO #32: списание XP и HP
        revert("Not implemented");
    }

    ///@notice Возвращает текущие характеристики игрока.
    ///@param player Адрес игрока.
    ///@return xp Количество опыта.
    ///@return level Уровень персонажа.
    ///@return hp Текущее здоровье.
    function getStats(address player)
        public
        view
        override
        returns (uint256 xp, uint256 level, uint256 hp)
    {
        PlayerStats storage stats = playerStats[player];

        xp = stats.xp;
        level = 1 + xp / 100;
        hp = MAX_HP - stats.lostHP;
    }

    ///@notice Возвращает потенциальную награду и штраф.
    ///@param player Адрес игрока.
    ///@return rewardXP Опыт за успешный квест.
    ///@return penaltyXP Потеря опыта за провал.
    function previewRewards(
        address player
    ) external pure override returns (
        uint256 rewardXP,
        uint256 penaltyXP
    ) {
        //TODO #32: расчёт по таблице Эло
        revert("Not implemented");
    }

    ///@notice Изменяет базовый адрес метаданных предметов.
    ///@dev Доступна только создателю контракта.
    ///@param newBaseURI Новый базовый адрес с завершающим слешем.
    function setBaseURI(string calldata newBaseURI) external {
        require(msg.sender == deployer, "Only deployer");

        _validateBaseURI(newBaseURI);

        _setURI(newBaseURI);

        emit BaseURIUpdated(newBaseURI);
    }

    ///@notice Возвращает ссылку на метаданные предмета.
    ///@param id Идентификатор предмета.
    ///@return Ссылка на JSON-файл предмета.
    function uri(uint256 id)
        public
        view
        override
        returns (string memory)
    {
        return string.concat(
            super.uri(id),
            Strings.toString(id),
            ".json"
        );
    }

    ///@notice Проверяет поддержку интерфейсов контракта.
    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC1155, AccessControl)
        returns (bool)
    {
        return
            interfaceId == type(IGuildRewards).interfaceId ||
            super.supportsInterface(interfaceId);
    }

    ///@notice Проверяет корректность базового URI.
    function _validateBaseURI(string memory baseURI) internal pure {
        bytes memory value = bytes(baseURI);

        require(value.length > 0, "Empty URI");
        require(value[value.length - 1] == "/", "Missing trailing slash");
    }
}