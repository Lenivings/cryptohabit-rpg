import { expect } from "chai";
import { network } from "hardhat";
import GameModule from "../ignition/modules/GameModule.js";

describe("GameModule", function () {
  it("Корректно разворачивает контракты, назначает роль и переводит казну", async function () {
    const { ethers, ignition } = await network.create();

    const [, treasury] = await ethers.getSigners();

    // Разворачиваем все три контракта через Ignition.
    const { goldToken, guildRewards, questManager } = await ignition.deploy(
      GameModule,
    );

    // Получаем адреса контрактов.
    const goldTokenAddress = await goldToken.getAddress();
    const guildRewardsAddress = await guildRewards.getAddress();
    const questManagerAddress = await questManager.getAddress();

    // Проверяем связи между контрактами.
    expect(await questManager.goldToken()).to.equal(goldTokenAddress);

    expect(await questManager.guildRewards()).to.equal(guildRewardsAddress);

    expect(await guildRewards.questManager()).to.equal(questManagerAddress);

    // Проверяем назначение роли QuestManager.
    const role = await guildRewards.QUEST_MANAGER_ROLE();

    expect(await guildRewards.hasRole(role, questManagerAddress)).to.equal(
      true,
    );

    // Ожидаемый размер стартовой казны.
    const expectedTreasury = ethers.parseEther("1000000");

    // Проверяем баланс QuestManager.
    expect(await goldToken.balanceOf(questManagerAddress)).to.equal(
      expectedTreasury,
    );

    // Проверяем свободную казну.
    expect(await questManager.freeTreasury()).to.equal(expectedTreasury);

    // На аккаунте №1 не должно остаться GOLD.
    expect(await goldToken.balanceOf(treasury.address)).to.equal(0n);
  });
});
