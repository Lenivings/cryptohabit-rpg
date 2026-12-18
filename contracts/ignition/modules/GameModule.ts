import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";
import GoldTokenModule from "./GoldToken.js";

export default buildModule("GameModule", (m) => {
  const deployer = m.getAccount(0);
  const treasury = m.getAccount(1);

  //первоначальные судьи гильдии.
  const judges = [m.getAccount(4), m.getAccount(5), m.getAccount(6)];

  //используем существующий модуль развёртывания GoldToken.
  //начальный миллион GOLD получает Account 1.
  const { goldToken } = m.useModule(GoldTokenModule);

  //базовый адрес метаданных NFT.
  const baseURI = m.getParameter("baseURI", "http://127.0.0.1:5173/metadata/");

  const guildRewards = m.contract("GuildRewards", [baseURI]);

  //разворачиваем QuestManager.
  //передаём адреса GoldToken и GuildRewards.
  const questManager = m.contract("QuestManager", [goldToken, guildRewards]);

  //присваиваем первоначальным судьям второй уровень.
  const initJudges = m.call(guildRewards, "initializeJudges", [judges], {
    from: deployer,
  });

  //назначаем QuestManager право управлять GuildRewards.
  m.call(guildRewards, "setQuestManager", [questManager], {
    from: deployer,
    after: [initJudges],
  });

  //переводим стартовую казну на QuestManager.
  m.call(goldToken, "transfer", [questManager, 1_000_000n * 10n ** 18n], {
    from: treasury,
  });

  return {
    goldToken,
    guildRewards,
    questManager,
  };
});
