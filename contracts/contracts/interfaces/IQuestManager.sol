
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.39;

interface IQuestManager {
    // -------------------------------------------------------------------------
    // Перечисления
    // -------------------------------------------------------------------------

    /// @notice Статусы квеста.
    enum Status {
        Active,
        ProofSubmitted,
        Completed,
        Failed,
        Expired
    }

    /// @notice Сферы квеста.
    enum Category {
        Sport,
        Study,
        Code,
        Routine,
        Focus
    }

    // -------------------------------------------------------------------------
    // Структуры квеста
    // -------------------------------------------------------------------------

    /// @notice Содержит информацию о квесте.
    struct Quest {
        address player;
        string description;
        uint256 stake;
        uint256 deadline;
        address[] judges;
        string proofURI;
        uint256 votesFor;
        uint256 votesAgainst;
        Status status;
        Category category;
    }

    // -------------------------------------------------------------------------
    // События
    // -------------------------------------------------------------------------

    /// @notice При создании нового квеста.
    event QuestCreated(
        uint256 indexed questId,
        address indexed player,
        uint256 stake,
        uint256 deadline,
        Category category
    );

    /// @notice При публикации автором квеста доказательства.
    event ProofSubmitted(
        uint256 indexed questId,
        string proofURI
    );

    /// @notice При отдаче голоса судьей.
    event Voted(
        uint256 indexed questId,
        address indexed judge,
        bool support
    );

    /// @notice При окончании жизненного цикла квеста.
    /// @param successful True если квест выполнен, иначе False.
    event QuestResolved(
        uint256 indexed questId,
        address indexed player,
        bool successful
    );

    /// @notice Квест завершён по истечении срока голосования без большинства.
    /// @param questId Идентификатор квеста.
    /// @param stake Возвращённая игроку ставка.
    /// @param silentJudges Судьи, не проголосовавшие в срок.
    event QuestExpired(
        uint256 indexed questId,
        uint256 stake,
        address[] silentJudges
    );

    // -------------------------------------------------------------------------
    // Кастомные ошибки
    // -------------------------------------------------------------------------

    error QuestNotFound();
    error WrongStatus(Status currentStatus); // Функция вызвана в недопустимом состоянии

    error InvalidStake();
    error InvalidDeadline();
    error InvalidJudges(); // Некорректное количество судей (не нечетное)
    error DuplicateJudge(address judge);
    error PlayerCannotBeJudge();

    error NotQuestCreator();
    error NotJudge();
    error AlreadyVoted();

    error EmptyDescription();
    error EmptyProofURI();

    error ProofDeadlineNotPassed(); // Попытка закрыть тест до выхода дедлайна 
    error ProofDeadlinePassed(); // Попытка загрузки доказательства после дедлайна
    error VotingDeadlineNotPassed(); // Попытка закрыть квест до окончания голосования
    error VotingDeadlinePassed();

    error InsufficientBalance(); // Недостаточно средств игрока
    error InsufficientAllowance(); // Недостаточно разрешения на списание ставки
    error InsufficientTreasury(); // Недостаточно средств казны
    error InsufficientLevel();

    // -------------------------------------------------------------------------
    // Функции
    // -------------------------------------------------------------------------

    /// @notice Создает новый квест.
    /// @dev Вызывается игроком.
    /// @param description Описание квеста.
    /// @param stake Ставка в GOLD.
    /// @param deadline Дедлайн предоставления доказательства.
    /// @param judges Адреса подписываемых судей (3,5,7).
    /// @return questId УИД квеста.
    function createQuest(
        string calldata description,
        uint256 stake,
        uint256 deadline,
        address[] calldata judges,
        Category category
    ) external returns (uint256 questId);

    /// @notice Предоставляет доказательство выполнения квеста.
    /// @dev Вызывается автором квеста при статусе квеста "Active".
    /// @param questId УИД квеста.
    /// @param proofURI Ссылка на доказательство.
    function submitProof(
        uint256 questId,
        string calldata proofURI
    ) external;

    /// @notice Голосует по предоставленному доказательству выполнения квеста.
    /// @dev Вызывается подписанным судьей пока статус квеста "ProofSubmitted".
    /// @param questId УИД квеста.
    /// @param support True - "За", False - "Против".
    function vote(
        uint256 questId,
        bool support
    ) external;

    /// @notice Завершает квест после истечения дедлайна(ов).
    /// @dev Вызывается любым адресом.
    ///      Активный квест без доказательство приобретает статус "Failed" после истечения дедлайна.
    ///      Квест с доказательством без выявленного большинства голосом приобретает статус "Expired" 
    ///      после истечения срока голосования.
    /// @param questId Unique identifier of the quest.
    function finalizeQuest(uint256 questId) external;

    /// @notice Возвращает полную информацию о квесте.
    /// @dev Вызывается любым адресом.
    /// @param questId УИД квеста.
    /// @return quest Полные данные о квесте.
    function getQuest(
        uint256 questId
    ) external view returns (Quest memory quest);

    /// @notice Возвращает идентификаторы всех квестов, созданных игроком.
    /// @dev Вызывается любым адресом.
    /// @param player Адрес игрока.
    /// @return questIds Массив идентификаторов квестов.
    function getQuestsByPlayer(
        address player
    ) external view returns (uint256[] memory questIds);

    /// @notice Возвращает идентификаторы всех квестов, назначенных судье.
    /// @dev Вызывается любым адресом.
    /// @param judge Адрес судьи.
    /// @return questIds Массив идентификаторов квестов.
    function getQuestsByJudge(
        address judge
    ) external view returns (uint256[] memory questIds);

    /// @notice Проверяет, исчерпал ли судья дневной лимит голосований.
    /// @dev Использует текущие сутки по часовому поясу UTC+8.
    function hasReachedDailyVoteLimit(
        address judge
    ) external view returns (bool);

    /// @notice Возвращает продолжительность периода голосования в секундах.
    /// @dev В реализации VOTING_PERIOD должна быть представлена ​​как открытая константа.
    /// @return Продолжительность периода голосования (2 дня).
    function VOTING_PERIOD() external view returns (uint256);
}
