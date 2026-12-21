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

    //редкость игровых предметов
    ///@notice Уровни редкости предметов.
    enum Rarity {
        Common,
        Rare,
        Epic
    }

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

    //параметры игровой прогрессии

    uint256 public constant XP_PER_LEVEL = 100;
    uint256 public constant HP_REWARD = 10;
    uint256 public constant HP_PENALTY = 20;
    uint256 public constant MIN_XP_REWARD = 1;

    //параметры рейтинговой системы Эло

    uint256 public constant ELO_K = 50;
    uint256 public constant ELO_SCALE = 10_000;

    //коэффициенты Эло для уровней 1–18+
    uint16[18] private eloTable = [
        uint16(32),    // Уровень 1
        56,            // Уровень 2
        99,            // Уровень 3
        175,           // Уровень 4
        307,           // Уровень 5
        532,           // Уровень 6
        909,           // Уровень 7
        1510,          // Уровень 8
        2403,          // Уровень 9
        3599,          // Уровень 10
        5000,          // Уровень 11
        6401,          // Уровень 12
        7597,          // Уровень 13
        8490,          // Уровень 14
        9091,          // Уровень 15
        9468,          // Уровень 16
        9693,          // Уровень 17
        9825           // Уровень 18+
    ];

    struct PlayerStats {
        uint256 xp;
        uint256 lostHP;
    }

    mapping(address => PlayerStats) private playerStats;

    ///@notice Признак завершения первоначальной настройки судей.
    bool public judgesInitialized;

    ///@notice Первоначальным судьям присвоен второй уровень.
    ///@param judges Адреса первоначальных судей.
    event JudgesInitialized(address[3] judges);

    ///@notice Изменение базового адреса метаданных.
    event BaseURIUpdated(string newBaseURI);

    ///@notice Создаёт контракт игровых наград.
    ///@param baseURI Базовый адрес метаданных предметов.
    constructor(string memory baseURI) ERC1155(baseURI) {
        _validateBaseURI(baseURI);
        deployer = msg.sender;
    }

    ///@notice Присваивает второй уровень трём первоначальным судьям.
    ///@dev Вызывается создателем контракта один раз до назначения QuestManager.
    ///@param judges Адреса первоначальных судей.
    function initializeJudges(address[3] calldata judges) external {
        require(msg.sender == deployer, "Only deployer");
        require(!judgesInitialized, "Judges already initialized");
        require(questManager == address(0), "QuestManager already configured");

        //проверяем адреса судей.
        for (uint256 i = 0; i < judges.length; i++) {
            require(judges[i] != address(0), "Invalid judge address");

            //проверяем отсутствие повторяющихся адресов.
            for (uint256 j = 0; j < i; j++) {
                require(judges[i] != judges[j], "Duplicate judge");
            }
        }

        //запрещаем повторную инициализацию.
        judgesInitialized = true;

        //присваиваем каждому судье второй уровень.
        for (uint256 i = 0; i < judges.length; i++) {
            address judge = judges[i];

            playerStats[judge].xp = XP_PER_LEVEL;

            emit StatsChanged(
                judge,
                0,
                XP_PER_LEVEL,
                MAX_HP,
                MAX_HP,
                1,
                2
            );
        }

        emit JudgesInitialized(judges);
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

    ///@notice Возвращает коэффициент Эло для уровня игрока.
    ///@param level Текущий уровень персонажа.
    function _getEloCoefficient(uint256 level)
        internal
        view
        returns (uint256)
    {
        if (level >= eloTable.length) {
            return eloTable[eloTable.length - 1];
        }

        return eloTable[level - 1];
    }

    ///@notice Рассчитывает награду и штраф по системе Эло.
    ///@param xp Текущий опыт игрока.
    ///@param level Текущий уровень игрока.
    ///@param hp Здоровье игрока до восстановления.
    function _calculateRewards(
        uint256 xp,
        uint256 level,
        uint256 hp
    ) internal view returns (
        uint256 rewardXP,
        uint256 penaltyXP
    ) {
        uint256 expected = _getEloCoefficient(level);

        rewardXP =
            ELO_K * (ELO_SCALE - expected) * hp /
            (ELO_SCALE * MAX_HP);

        if (rewardXP < MIN_XP_REWARD) {
            rewardXP = MIN_XP_REWARD;
        }

        penaltyXP = ELO_K * expected / ELO_SCALE;

        if (penaltyXP > xp) {
            penaltyXP = xp;
        }
    }

    ///@notice Обновляет характеристики игрока по результату квеста.
    ///@param player Адрес игрока.
    ///@param success Результат выполнения квеста.
    function _updateStats(address player, bool success) internal {
        PlayerStats storage stats = playerStats[player];

        (uint256 oldXP, uint256 oldLevel, uint256 oldHP) =
            getStats(player);

        (uint256 rewardXP, uint256 penaltyXP) =
            _calculateRewards(oldXP, oldLevel, oldHP);

        if (success) {
            stats.xp += rewardXP;

            stats.lostHP = stats.lostHP > HP_REWARD
                ? stats.lostHP - HP_REWARD
                : 0;
        } else {
            stats.xp -= penaltyXP;

            stats.lostHP = oldHP > HP_PENALTY
                ? stats.lostHP + HP_PENALTY
                : MAX_HP;
        }

        (uint256 newXP, uint256 newLevel, uint256 newHP) =
            getStats(player);

        emit StatsChanged(
            player,
            oldXP,
            newXP,
            oldHP,
            newHP,
            oldLevel,
            newLevel
        );
    }

    ///@notice Генерирует псевдослучайное число для квеста.
    ///@param player Адрес игрока.
    ///@param questId Идентификатор квеста.
    function _generateRandom(
        address player,
        uint256 questId
    ) internal view returns (uint256) {
        return uint256(
            keccak256(
                abi.encode(
                    block.prevrandao,
                    questId,
                    player
                )
            )
        );
    }

    ///@notice Определяет редкость предмета по случайному числу.
    ///@param random Сгенерированное псевдослучайное число.
    ///@return Редкость выпавшего предмета.
    function _getRarity(uint256 random)
        internal
        pure
        returns (Rarity)
    {
        uint256 roll = random % 100;

        if (roll < 60) {
            return Rarity.Common;
        }

        if (roll < 90) {
            return Rarity.Rare;
        }

        return Rarity.Epic;
    }

    ///@notice Возвращает пул обычных предметов.
    ///@param category Сфера квеста.
    function _getCommonPool(IQuestManager.Category category)
        internal
        pure
        returns (uint256[3] memory)
    {
        if (category == IQuestManager.Category.Sport) {
            return [uint256(9), 10, 0];
        }

        if (category == IQuestManager.Category.Study) {
            return [uint256(3), 7, 8];
        }

        if (category == IQuestManager.Category.Code) {
            return [uint256(5), 0, 0];
        }

        if (category == IQuestManager.Category.Routine) {
            return [uint256(2), 4, 6];
        }

        // Focus
        return [uint256(1), 0, 0];
    }

    ///@notice Возвращает пул редких предметов.
    ///@param category Сфера квеста.
    function _getRarePool(IQuestManager.Category category)
        internal
        pure
        returns (uint256[3] memory)
    {
        if (category == IQuestManager.Category.Sport) {
            return [uint256(16), 0, 0];
        }

        if (category == IQuestManager.Category.Study) {
            return [uint256(0), 0, 0];
        }

        if (category == IQuestManager.Category.Code) {
            return [uint256(12), 15, 0];
        }

        if (category == IQuestManager.Category.Routine) {
            return [uint256(13), 0, 0];
        }

        // Focus
        return [uint256(11), 14, 0];
    }

    ///@notice Возвращает пул эпических предметов.
    ///@param category Сфера квеста.
    function _getEpicPool(IQuestManager.Category category)
        internal
        pure
        returns (uint256[3] memory)
    {
        if (category == IQuestManager.Category.Code) {
            return [uint256(18), 19, 20];
        }

        if (category == IQuestManager.Category.Routine) {
            return [uint256(17), 18, 20];
        }

        // Универсальные предметы для Sport, Study и Focus
        return [uint256(18), 20, 0];
    }

    ///@notice Возвращает пул предметов по редкости и сфере.
    function _getPool(
        Rarity rarity,
        IQuestManager.Category category
    ) internal pure returns (uint256[3] memory) {
        if (rarity == Rarity.Common) {
            return _getCommonPool(category);
        }

        if (rarity == Rarity.Rare) {
            return _getRarePool(category);
        }

        return _getEpicPool(category);
    }

    ///@notice Выбирает предмет из всей категории редкости.
    function _getFallbackItem(
        Rarity rarity,
        uint256 random
    ) internal pure returns (uint256) {
        if (rarity == Rarity.Common) {
            return 1 + (random % 10);
        }

        if (rarity == Rarity.Rare) {
            return 11 + (random % 6);
        }

        return 17 + (random % 4);
    }

    ///@notice Выбирает случайный предмет из подходящего пула.
    function _selectItem(
        Rarity rarity,
        IQuestManager.Category category,
        uint256 random
    ) internal pure returns (uint256) {
        uint256[3] memory pool = _getPool(rarity, category);

        uint256 count = 0;

        //считаем количество доступных предметов
        while (count < pool.length && pool[count] != 0) {
            count++;
        }

        //если пул пуст, выбираем любой предмет этой редкости
        if (count == 0) {
            return _getFallbackItem(rarity, random);
        }

        //выбираем случайный предмет
        return pool[random % count];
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

        //генерируем псевдослучайное число
        uint256 random = _generateRandom(player, questId);

        //определяем редкость предмета
        Rarity rarity = _getRarity(random);

        //выбираем предмет с учётом сферы квеста
        uint256 itemId = _selectItem(rarity, category, random / 100);

        //начисляем XP и восстанавливаем HP
        _updateStats(player, true);

        _awardItem(player, itemId, questId);
    }

    ///@notice Применяет штраф за проваленный квест.
    ///@dev Доступна только QuestManager.
    ///@param player Адрес игрока.
    function penalizePlayer(
        address player
    ) external override onlyRole(QUEST_MANAGER_ROLE) {
        //списываем XP и HP
        _updateStats(player, false);
    }

    ///@notice Применяет штраф к судье за отсутствие голоса.
    ///@dev Доступна только QuestManager.
    ///@dev Штраф составляет 25% обычного штрафа за провал квеста.
    ///@dev Здоровье судьи не изменяется.
    ///@param judge Адрес судьи.
    function penalizeJudge(
        address judge
    ) external override onlyRole(QUEST_MANAGER_ROLE) {

        //получаем характеристики судьи до применения штрафа
        (uint256 oldXP, uint256 oldLevel, uint256 oldHP) =
            getStats(judge);

        //получаем коэффициент Эло текущего уровня
        uint256 expected = _getEloCoefficient(oldLevel);

        //рассчитываем 25% обычного штрафа одним делением
        uint256 penaltyXP = ELO_K * expected / (ELO_SCALE * 4);

        //не допускаем списания опыта ниже нуля
        if (penaltyXP > oldXP) {
            penaltyXP = oldXP;
        }

        //списываем опыт без изменения здоровья
        playerStats[judge].xp -= penaltyXP;

        //получаем обновлённые характеристики судьи
        (uint256 newXP, uint256 newLevel, uint256 newHP) =
            getStats(judge);

        //уведомляем об изменении характеристик
        emit StatsChanged(
            judge,
            oldXP,
            newXP,
            oldHP,
            newHP,
            oldLevel,
            newLevel
        );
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
        level = 1 + xp / XP_PER_LEVEL;
        hp = MAX_HP - stats.lostHP;
    }

    ///@notice Возвращает потенциальную награду и штраф.
    ///@param player Адрес игрока.
    ///@return rewardXP Опыт за успешный квест.
    ///@return penaltyXP Потеря опыта за провал.
    function previewRewards(
        address player
    ) external view override returns (
        uint256 rewardXP,
        uint256 penaltyXP
    ) {
        (uint256 xp, uint256 level, uint256 hp) = getStats(player);

        return _calculateRewards(xp, level, hp);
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