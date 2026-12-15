import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("GameModule", (m) => {
    const deployer = m.getAccount(0);

    // Разворачиваем GoldToken.
    // Начальный миллион GOLD получает deployer.
    const goldToken = m.contract("GoldToken", [deployer]);

    // Разворачиваем QuestManager с адресом GoldToken.
    const questManager = m.contract("QuestManager", [goldToken]);

    // Автоматически переводим стартовую казну на QuestManager.
    m.call(goldToken, "transfer", [
        questManager,
        1_000_000n * 10n ** 18n
    ]);

    return { goldToken, questManager };
});