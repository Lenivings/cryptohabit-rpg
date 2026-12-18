import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";
import GoldTokenModule from "./GoldToken.js";

export default buildModule("GameModule", (m) => {
  const deployer = m.getAccount(0);
  const treasury = m.getAccount(1);

  // Используем существующий модуль развёртывания GoldToken.
  // Начальный миллион GOLD получает Account 1.
  const { goldToken } = m.useModule(GoldTokenModule);

  // Базовый адрес метаданных NFT.
  const baseURI = m.getParameter("baseURI", "http://127.0.0.1:5173/metadata/");

  const guildRewards = m.contract("GuildRewards", [baseURI]);

  // Разворачиваем QuestManager.
  // Передаём адреса GoldToken и GuildRewards.
  const questManager = m.contract("QuestManager", [goldToken, guildRewards]);

  // Назначаем QuestManager право управлять GuildRewards.
  m.call(guildRewards, "setQuestManager", [questManager], { from: deployer });

  // Переводим стартовую казну на QuestManager.
  m.call(goldToken, "transfer", [questManager, 1_000_000n * 10n ** 18n], {
    from: treasury,
  });

  return {
    goldToken,
    guildRewards,
    questManager,
  };
});
