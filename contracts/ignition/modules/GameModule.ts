import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("GameModule", (m) => {
    const deployer = m.getAccount(0);
    const treasury = m.getAccount(1);

    // Разворачиваем GoldToken.
    // Начальный миллион GOLD получает Account 1.
    const goldToken = m.contract("GoldToken", [treasury]);

    // Разворачиваем GuildRewards.
    // Account 0 становится владельцем контракта.
    const guildRewards = m.contract("GuildRewards", [
        "https://YOUR_FRONTEND_DOMAIN/metadata/" // !!!ЗАГЛУШКА МЕТАДАННЫХ
    ]);

    // Разворачиваем QuestManager.
    // Передаём адреса GoldToken и GuildRewards.
    const questManager = m.contract("QuestManager", [
        goldToken,
        guildRewards
    ]);

    // Назначаем QuestManager право управлять GuildRewards.
    m.call(
        guildRewards,
        "setQuestManager",
        [questManager],
        { from: deployer }
    );

    // Переводим стартовую казну на QuestManager.
    m.call(
        goldToken,
        "transfer",
        [
            questManager,
            1_000_000n * 10n ** 18n
        ],
        { from: treasury }
    );

    return {
        goldToken,
        guildRewards,
        questManager
    };
});