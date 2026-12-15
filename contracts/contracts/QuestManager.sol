// SPDX-License-Identifier: MIT
pragma solidity ^0.8.39;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

import {IQuestManager} from "./interfaces/IQuestManager.sol";

/// @title QuestManager
/// @notice Хранит квесты и реализует создание квестов.
contract QuestManager is IQuestManager, ReentrancyGuard {
    using SafeERC20 for IERC20;

    error InvalidTokenAddress();

    // -------------------------------------------------------------------------
    // Константы
    // -------------------------------------------------------------------------

    uint256 public constant VOTING_PERIOD = 2 days;
    uint256 public constant MIN_STAKE = 10 ether;
    uint256 public constant MAX_STAKE = 60_000 ether;
    uint256 public constant JUDGE_REWARD_PERCENT = 10;
    uint256 public constant PLAYER_BONUS_PERCENT = 20;
    uint256 public constant MIN_JUDGE_REWARD = 3 ether;

    // -------------------------------------------------------------------------
    // Внешние зависимости
    // -------------------------------------------------------------------------

    IERC20 public immutable goldToken;

    // -------------------------------------------------------------------------
    // Хранилище квестов
    // -------------------------------------------------------------------------

    uint256 public nextQuestId = 1;

    mapping(uint256 questId => Quest quest) private quests;
    mapping(address player => uint256[] questIds) private playerQuests;
    mapping(address judge => uint256[] questIds) private judgeQuests;

    // -------------------------------------------------------------------------
    // Учет голосов
    // -------------------------------------------------------------------------
    
    mapping(uint256 questId => mapping(address judge => bool)) public hasVoted;
    mapping(uint256 questId => mapping(address judge => bool)) public votes;

    // -------------------------------------------------------------------------
    // Учет средств
    // -------------------------------------------------------------------------

    /// @notice Сумма ставок, которые пока находятся на рассмотрении.
    uint256 public activeStakes;

    /// @notice Средства казны, зарезервированные под потенциальные выплаты.
    uint256 public reservedRewards;

    /// @notice Размер резерва наград для конкретного квеста.
    mapping(uint256 questId => uint256 amount) public questReservedRewards;

    // -------------------------------------------------------------------------
    // Конструктор
    // -------------------------------------------------------------------------

    /// @param goldTokenAddress Адрес развернутого контракта GOLD.
    constructor(address goldTokenAddress) {
        if (goldTokenAddress == address(0)) revert InvalidTokenAddress();
        goldToken = IERC20(goldTokenAddress);
    }

    // -------------------------------------------------------------------------
    // Вспомогательные функции
    // -------------------------------------------------------------------------

    /// @notice Завершение квеста.
    function _resolveQuest(
        uint256 questId,
        bool successful
    ) internal {
        Quest storage quest = quests[questId];

        // Сначала обновляем состояние и обязательства
        quest.status = successful ? Status.Completed : Status.Failed;

        activeStakes -= quest.stake;

        uint256 reservedAmount = questReservedRewards[questId];

        reservedRewards -= reservedAmount;
        questReservedRewards[questId] = 0;

        // При успехе возвращаем ставку и выплачиваем бонус
        if (successful) {
            uint256 playerBonus =
                (quest.stake * PLAYER_BONUS_PERCENT) / 100;

            goldToken.safeTransfer(
                quest.player,
                quest.stake + playerBonus
            );
        }

        // Выплачиваем награды судьям, поддержавшим большинство
        uint256 judgeReward =
            (quest.stake * JUDGE_REWARD_PERCENT) / 100;

        if (judgeReward < MIN_JUDGE_REWARD) {
            judgeReward = MIN_JUDGE_REWARD;
        }

        for (uint256 i = 0; i < quest.judges.length; ++i) {
            address judge = quest.judges[i];

            if (
                hasVoted[questId][judge] &&
                votes[questId][judge] == successful
            ) {
                goldToken.safeTransfer(judge, judgeReward);
            }
        }

        emit QuestResolved(questId, quest.player, successful);
    }

    // -------------------------------------------------------------------------
    // Создание квеста
    // -------------------------------------------------------------------------

    function createQuest(
        string calldata description,
        uint256 stake,
        uint256 deadline,
        address[] calldata judges,
        Category category
    ) external override nonReentrant returns (uint256 questId) {
        // Проверка описания.
        if (bytes(description).length == 0) revert EmptyDescription();

        // Проверка размера ставки.
        if (stake < MIN_STAKE || stake > MAX_STAKE) revert InvalidStake();

        // Дедлайн должен быть строго в будущем.
        if (deadline <= block.timestamp) revert InvalidDeadline();

        // Допускается только 3, 5 или 7 судей.
        uint256 judgesCount = judges.length;
        if (judgesCount != 3 && judgesCount != 5 && judgesCount != 7) {
            revert InvalidJudges();
        }

        // Проверка адресов судей, их уникальности и отсутствия игрока.
        for (uint256 i = 0; i < judgesCount; ++i) {
            address judge = judges[i];

            if (judge == msg.sender) revert PlayerCannotBeJudge();
            if (judge == address(0)) revert InvalidJudges();

            for (uint256 j = 0; j < i; ++j) {
                if (judges[j] == judge) revert DuplicateJudge(judge);
            }
        }

        // Проверка баланса игрока.
        if (goldToken.balanceOf(msg.sender) < stake) {
            revert InsufficientBalance();
        }

        // Проверка разрешения на списание ставки.
        if (goldToken.allowance(msg.sender, address(this)) < stake) {
            revert InsufficientAllowance();
        }

        // Проверка свободной казны ДО получения ставки.
        // Ставка игрока не должна использоваться для резервирования наград.
        uint256 requiredReserve = _calculateRequiredReserve(stake, judgesCount);
        if (freeTreasury() < requiredReserve) {
            revert InsufficientTreasury();
        }

        // Списание ставки. При ошибке SafeERC20 вся транзакция откатится.
        goldToken.safeTransferFrom(msg.sender, address(this), stake);

        // Запись квеста и финансовых обязательств.
        questId = nextQuestId++;

        Quest storage quest = quests[questId];
        quest.player = msg.sender;
        quest.description = description;
        quest.stake = stake;
        quest.deadline = deadline;
        quest.judges = judges;
        quest.status = Status.Active;
        quest.category = category;

        playerQuests[msg.sender].push(questId);

        for (uint256 i = 0; i < judgesCount; ++i) {
            judgeQuests[judges[i]].push(questId);
        }

        activeStakes += stake;
        reservedRewards += requiredReserve;
        questReservedRewards[questId] = requiredReserve;

        emit QuestCreated(questId, msg.sender, stake, deadline, category);
    }

    // -------------------------------------------------------------------------
    // Предоставление доказательства
    // -------------------------------------------------------------------------

    function submitProof(
        uint256 questId,
        string calldata proofURI
    ) external override {
        // Проверка существования квеста
        if (questId == 0 || questId >= nextQuestId) {
            revert QuestNotFound();
        }

        Quest storage quest = quests[questId];

        // Проверка на владельца квеста
        if (quest.player != msg.sender) {
            revert NotQuestCreator();
        }

        // Проверка состояния квеста
        if (quest.status != Status.Active) {
            revert WrongStatus(quest.status);
        }

        // Проверка соблюдения срока предоставления пруфа
        if (block.timestamp >= quest.deadline) {
            revert ProofDeadlinePassed();
        }

        // Проверка на пустую ссылку
        if (bytes(proofURI).length == 0) {
            revert EmptyProofURI();
        }

        quest.proofURI = proofURI;
        quest.status = Status.ProofSubmitted;

        emit ProofSubmitted(questId, proofURI);
    }

    // -------------------------------------------------------------------------
    // Голосование судей
    // -------------------------------------------------------------------------

    function vote(
        uint256 questId,
        bool support
    ) external override nonReentrant {
        // Проверка существование квеста
        if (questId == 0 || questId >= nextQuestId) {
            revert QuestNotFound();
        }

        Quest storage quest = quests[questId];

        // Проверка состояния квеста
        if (quest.status != Status.ProofSubmitted) {
            revert WrongStatus(quest.status);
        }

        // Проверка судьи на авторство квеста
        bool isJudge = false;
        for (uint256 i = 0; i < quest.judges.length; ++i) {
            if (quest.judges[i] == msg.sender) {
                isJudge = true;
                break;
            }
        }
        if (!isJudge) revert NotJudge();

        // Проверка соблюдения срока голосования
        if (block.timestamp >= quest.deadline + VOTING_PERIOD) {
            revert VotingDeadlinePassed();
        }

        // Проверка повторного голосования
        if (hasVoted[questId][msg.sender]) {
            revert AlreadyVoted();
        }

        hasVoted[questId][msg.sender] = true;
        votes[questId][msg.sender] = support;

        if (support) {
            quest.votesFor++;
        } else {
            quest.votesAgainst++;
        }

        emit Voted(questId, msg.sender, support);

        uint256 majority = quest.judges.length / 2 + 1;

        if (quest.votesFor >= majority) {
            _resolveQuest(questId, true);
        } else if (quest.votesAgainst >= majority) {
            _resolveQuest(questId, false);
        }
    }

    // -------------------------------------------------------------------------
    // Получение информации
    // -------------------------------------------------------------------------

    function getQuest(
        uint256 questId
    ) external view override returns (Quest memory quest) {
        if (questId == 0 || questId >= nextQuestId) revert QuestNotFound();
        return quests[questId];
    }

    function getQuestsByPlayer(
        address player
    ) external view override returns (uint256[] memory questIds) {
        return playerQuests[player];
    }

    function getQuestsByJudge(
        address judge
    ) external view override returns (uint256[] memory questIds) {
        return judgeQuests[judge];
    }

    // -------------------------------------------------------------------------
    // Заглушки для остальных функций (этап vote)
    // -------------------------------------------------------------------------

    function finalizeQuest(
        uint256
    ) external pure override {
        revert("Not implemented");
    }

    // -------------------------------------------------------------------------
    // Казна
    // -------------------------------------------------------------------------

    /// @notice Свободная часть баланса QuestManager, не занятая ставками и резервами.
    function freeTreasury() public view returns (uint256) {
        uint256 balance = goldToken.balanceOf(address(this));
        uint256 liabilities = activeStakes + reservedRewards;

        // Защита от underflow при нарушении финансового инварианта.
        if (balance < liabilities) return 0;
        return balance - liabilities;
    }

    /// @dev Бонус игрока + максимальная сумма наград всем назначенным судьям.
    function _calculateRequiredReserve(
        uint256 stake,
        uint256 judgesCount
    ) internal pure returns (uint256) {
        uint256 playerBonus = (stake * PLAYER_BONUS_PERCENT) / 100;
        uint256 rewardPerJudge = (stake * JUDGE_REWARD_PERCENT) / 100;

        if (rewardPerJudge < MIN_JUDGE_REWARD) {
            rewardPerJudge = MIN_JUDGE_REWARD;
        }

        return playerBonus + rewardPerJudge * judgesCount;
    }
}
