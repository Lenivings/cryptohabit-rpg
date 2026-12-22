import { expect } from "chai";
import { network } from "hardhat";
import GameModule from "../ignition/modules/GameModule.js";

describe("GameIntegration", function () {
  it("Полный игровой цикл на настоящих контрактах", async function () {
    const { ethers, ignition, networkHelpers } = await network.create();

    //получаем тестовые аккаунты.
    const accounts = await ethers.getSigners();

    //определяем игрока и первоначальных судей.
    const player = accounts[2];
    const judge1 = accounts[4];
    const judge2 = accounts[5];
    const judge3 = accounts[6];

    //формируем массив адресов судей.
    const judges = [judge1.address, judge2.address, judge3.address];

    //разворачиваем настоящие контракты через GameModule.
    const deployed = await ignition.deploy(GameModule);

    //получаем типизированный экземпляр GoldToken.
    const goldToken = await ethers.getContractAt(
      "GoldToken",
      await deployed.goldToken.getAddress(),
    );

    //получаем типизированный экземпляр GuildRewards.
    const guildRewards = await ethers.getContractAt(
      "GuildRewards",
      await deployed.guildRewards.getAddress(),
    );

    //получаем типизированный экземпляр QuestManager.
    const questManager = await ethers.getContractAt(
      "QuestManager",
      await deployed.questManager.getAddress(),
    );

    //получаем адрес управляющего контракта.
    const managerAddress = await questManager.getAddress();

    //определяем экономические параметры квеста.
    const stake = ethers.parseEther("30");
    const playerBonus = ethers.parseEther("6");
    const judgeReward = ethers.parseEther("3");

    // Сохраняем первоначальный размер казны.
    const initialTreasury = await goldToken.balanceOf(managerAddress);

    //проверяем стартовый баланс казны.
    expect(initialTreasury).to.equal(ethers.parseEther("1000000"));

    //проверяем отсутствие активных ставок и резервов.
    expect(await questManager.activeStakes()).to.equal(0n);
    expect(await questManager.reservedRewards()).to.equal(0n);
    expect(await questManager.freeTreasury()).to.equal(initialTreasury);

    //игрок получает стартовые 100 GOLD.
    await goldToken.connect(player).faucet();

    //проверяем баланс игрока.
    expect(await goldToken.balanceOf(player.address)).to.equal(
      ethers.parseEther("100"),
    );

    //проверяем первоначальные характеристики игрока.
    const [initialXP, initialLevel, initialHP] = await guildRewards.getStats(
      player.address,
    );

    expect(initialXP).to.equal(0n);
    expect(initialLevel).to.equal(1n);
    expect(initialHP).to.equal(100n);

    //проверяем готовность всех трёх судей к голосованию.
    for (const judge of judges) {
      const [xp, level, hp] = await guildRewards.getStats(judge);

      expect(xp).to.equal(100n);
      expect(level).to.equal(2n);
      expect(hp).to.equal(100n);
    }

    //рассчитываем резерв казны на один квест.
    const reserve = playerBonus + judgeReward * BigInt(judges.length);

    //вспомогательная функция создания квеста.
    async function createQuest(description: string, category: number) {
      // Устанавливаем дедлайн через сутки.
      const deadline = (await networkHelpers.time.latest()) + 86400;

      //получаем идентификатор следующего квеста.
      const id = await questManager.nextQuestId();

      //разрешаем списание ставки.
      await goldToken.connect(player).approve(managerAddress, stake);

      //создаём квест.
      await questManager
        .connect(player)
        .createQuest(description, stake, deadline, judges, category);

      return { id, deadline };
    }

    // Сценарий №1. Провал квеста без доказательства.

    // Создаём квест в сфере спорта.
    const noProof = await createQuest("Пробежать 5 км", 0);

    // Проверяем списание ставки игрока.
    expect(await goldToken.balanceOf(player.address)).to.equal(
      ethers.parseEther("70"),
    );

    // Проверяем активные ставки и резервирование наград.
    expect(await questManager.activeStakes()).to.equal(stake);
    expect(await questManager.reservedRewards()).to.equal(reserve);

    expect(await questManager.freeTreasury()).to.equal(
      initialTreasury - reserve,
    );

    // Перематываем время за пределы дедлайна.
    await networkHelpers.time.increaseTo(noProof.deadline + 1);

    // Получаем ожидаемый штраф перед завершением квеста.
    const [, noProofPenalty] = await guildRewards.previewRewards(
      player.address,
    );

    // Завершаем квест без предоставленного доказательства.
    await expect(questManager.finalizeQuest(noProof.id))
      .to.emit(questManager, "QuestResolved")
      .withArgs(noProof.id, player.address, false);

    // Проверяем статус Failed.
    const noProofQuest = await questManager.getQuest(noProof.id);

    expect(noProofQuest.status).to.equal(3n);

    // Проверяем характеристики игрока после провала.
    const [noProofXP, noProofLevel, noProofHP] = await guildRewards.getStats(
      player.address,
    );

    expect(noProofXP).to.equal(0n);
    expect(noProofLevel).to.equal(1n);
    expect(noProofHP).to.equal(80n);

    //сравниваем фактический штраф с предварительным расчётом.
    expect(initialXP - noProofXP).to.equal(noProofPenalty);

    //проверяем отсутствие возврата ставки.
    expect(await goldToken.balanceOf(player.address)).to.equal(
      ethers.parseEther("70"),
    );

    //проверяем поступление ставки в казну.
    expect(await goldToken.balanceOf(managerAddress)).to.equal(
      initialTreasury + stake,
    );

    //проверяем освобождение резервов.
    expect(await questManager.activeStakes()).to.equal(0n);
    expect(await questManager.reservedRewards()).to.equal(0n);

    expect(await questManager.freeTreasury()).to.equal(initialTreasury + stake);

    //проверяем отсутствие выплат судьям.
    for (const judge of judges) {
      expect(await goldToken.balanceOf(judge)).to.equal(0n);
    }

    //сценарий №2. Успешное выполнение квеста.

    //создаём квест в сфере программирования.
    const success = await createQuest(
      "Решить 5 задач по программированию",
      2, // Code
    );

    //проверяем списание ставки.
    expect(await goldToken.balanceOf(player.address)).to.equal(
      ethers.parseEther("40"),
    );

    //отправляем доказательство выполнения квеста.
    await questManager
      .connect(player)
      .submitProof(success.id, "https://example.com/proofs/code");

    //проверяем статус ProofSubmitted.
    const submittedQuest = await questManager.getQuest(success.id);

    expect(submittedQuest.status).to.equal(1n);

    //первый судья голосует за успешное выполнение.
    await questManager.connect(judge1).vote(success.id, true);

    //одного голоса недостаточно для завершения квеста.
    expect((await questManager.getQuest(success.id)).status).to.equal(1n);

    //получаем предварительный расчёт награды при 80 HP.
    const [expectedRewardXP] = await guildRewards.previewRewards(
      player.address,
    );

    expect(expectedRewardXP).to.equal(39n);

    //проверяем отсутствие предмета до выдачи награды.
    expect(await guildRewards.balanceOf(player.address, 15)).to.equal(0n);

    //фиксируем случайность следующего блока.
    // Для квеста №2 и Account #2 выпадает редкий предмет ID 15.
    await networkHelpers.setPrevRandao(10n);

    //второй судья голосует за, достигается большинство.
    const successTx = await questManager.connect(judge2).vote(success.id, true);

    //проверяем событие успешного завершения квеста.
    await expect(successTx)
      .to.emit(questManager, "QuestResolved")
      .withArgs(success.id, player.address, true);

    //проверяем событие выдачи NFT.
    await expect(successTx)
      .to.emit(guildRewards, "ItemAwarded")
      .withArgs(player.address, 15n, success.id);

    //проверяем событие изменения характеристик.
    await expect(successTx)
      .to.emit(guildRewards, "StatsChanged")
      .withArgs(player.address, 0n, 39n, 80n, 90n, 1n, 1n);

    //проверяем итоговый статус Completed.
    const completedQuest = await questManager.getQuest(success.id);

    expect(completedQuest.status).to.equal(2n);
    expect(completedQuest.votesFor).to.equal(2n);
    expect(completedQuest.votesAgainst).to.equal(0n);

    //проверяем возврат ставки и начисление бонуса.
    expect(await goldToken.balanceOf(player.address)).to.equal(
      ethers.parseEther("40") + stake + playerBonus,
    );

    //проверяем выплаты судьям, голосовавшим за.
    expect(await goldToken.balanceOf(judge1.address)).to.equal(judgeReward);
    expect(await goldToken.balanceOf(judge2.address)).to.equal(judgeReward);

    //третий судья не голосовал и награду не получает.
    expect(await goldToken.balanceOf(judge3.address)).to.equal(0n);

    //проверяем получение редкого NFT "Дискета сохранения".
    expect(await guildRewards.balanceOf(player.address, 15)).to.equal(1n);

    //получаем характеристики игрока после успеха.
    const [successXP, successLevel, successHP] = await guildRewards.getStats(
      player.address,
    );

    //сравниваем прогноз с фактически начисленным опытом.
    expect(successXP - noProofXP).to.equal(expectedRewardXP);

    //проверяем обновлённые характеристики.
    expect(successXP).to.equal(39n);
    expect(successLevel).to.equal(1n);
    expect(successHP).to.equal(90n);

    //рассчитываем оставшийся баланс казны.
    const treasuryAfterSuccess =
      initialTreasury + stake - playerBonus - judgeReward * 2n;

    //проверяем баланс казны после всех выплат.
    expect(await goldToken.balanceOf(managerAddress)).to.equal(
      treasuryAfterSuccess,
    );

    //проверяем освобождение ставок и резервов.
    expect(await questManager.activeStakes()).to.equal(0n);
    expect(await questManager.reservedRewards()).to.equal(0n);
    expect(await questManager.freeTreasury()).to.equal(treasuryAfterSuccess);

    //сценарий №3. Провал квеста по двум голосам против.

    //прокачиваем игрока до 5 уровня для проверки штрафа XP.
    const trainingWins = 8;

    for (let i = 0; i < trainingWins; i++) {
      //учитываем ограничение в три голосования в сутки.
      if (i % 3 === 0) {
        await networkHelpers.time.increase(86400);
      }

      //создаём тренировочный квест.
      const training = await createQuest(`Тренировка №${i + 1}`, 0);

      //отправляем доказательство выполнения.
      await questManager
        .connect(player)
        .submitProof(training.id, "https://example.com/proofs/training");

      //два судьи подтверждают выполнение квеста.
      await questManager.connect(judge1).vote(training.id, true);
      await questManager.connect(judge2).vote(training.id, true);

      //проверяем успешное завершение.
      expect((await questManager.getQuest(training.id)).status).to.equal(2n);
    }

    //получаем характеристики после тренировок.
    const [beforeFailXP, beforeFailLevel, beforeFailHP] =
      await guildRewards.getStats(player.address);

    expect(beforeFailXP).to.equal(426n);
    expect(beforeFailLevel).to.equal(5n);
    expect(beforeFailHP).to.equal(100n);

    //проверяем накопленный баланс игрока.
    expect(await goldToken.balanceOf(player.address)).to.equal(
      ethers.parseEther("124"),
    );

    //учитываем расходы казны на тренировочные квесты.
    const treasuryBeforeFailure =
      treasuryAfterSuccess -
      BigInt(trainingWins) * (playerBonus + judgeReward * 2n);

    expect(await questManager.freeTreasury()).to.equal(treasuryBeforeFailure);

    //проверяем предварительный расчёт штрафа.
    const [, expectedPenaltyXP] = await guildRewards.previewRewards(
      player.address,
    );

    expect(expectedPenaltyXP).to.equal(1n);

    //создаём квест, который будет провален.
    const failed = await createQuest("Лечь спать до 23:00", 3);

    //отправляем доказательство выполнения.
    await questManager
      .connect(player)
      .submitProof(failed.id, "https://example.com/proofs/sleep");

    //первый судья голосует против.
    await questManager.connect(judge1).vote(failed.id, false);

    //одного голоса недостаточно для завершения квеста.
    expect((await questManager.getQuest(failed.id)).status).to.equal(1n);

    //второй судья голосует против, достигается большинство.
    const failedTx = await questManager.connect(judge2).vote(failed.id, false);

    //проверяем событие провала квеста.
    await expect(failedTx)
      .to.emit(questManager, "QuestResolved")
      .withArgs(failed.id, player.address, false);

    //проверяем отсутствие выдачи NFT.
    await expect(failedTx).not.to.emit(guildRewards, "ItemAwarded");

    //проверяем событие изменения характеристик.
    await expect(failedTx)
      .to.emit(guildRewards, "StatsChanged")
      .withArgs(player.address, 426n, 425n, 100n, 80n, 5n, 5n);

    //проверяем итоговый статус Failed и количество голосов.
    const failedQuest = await questManager.getQuest(failed.id);

    expect(failedQuest.status).to.equal(3n);
    expect(failedQuest.votesFor).to.equal(0n);
    expect(failedQuest.votesAgainst).to.equal(2n);

    //получаем характеристики игрока после провала.
    const [failedXP, failedLevel, failedHP] = await guildRewards.getStats(
      player.address,
    );

    //сравниваем фактический штраф с прогнозом.
    expect(beforeFailXP - failedXP).to.equal(expectedPenaltyXP);

    //проверяем списание опыта и здоровья.
    expect(failedXP).to.equal(425n);
    expect(failedLevel).to.equal(5n);
    expect(failedHP).to.equal(80n);

    //проверяем потерю ставки игроком.
    expect(await goldToken.balanceOf(player.address)).to.equal(
      ethers.parseEther("94"),
    );

    //проверяем суммарные выплаты двум голосовавшим судьям.
    const totalJudgeReward = judgeReward * (BigInt(trainingWins) + 2n);

    expect(await goldToken.balanceOf(judge1.address)).to.equal(
      totalJudgeReward,
    );

    expect(await goldToken.balanceOf(judge2.address)).to.equal(
      totalJudgeReward,
    );

    //третий судья не голосовал и награду не получает.
    expect(await goldToken.balanceOf(judge3.address)).to.equal(0n);

    //учитываем поступление ставки и выплаты двум судьям.
    const treasuryAfterFailure =
      treasuryBeforeFailure + stake - judgeReward * 2n;

    //проверяем итоговый баланс казны.
    expect(await goldToken.balanceOf(managerAddress)).to.equal(
      treasuryAfterFailure,
    );

    //проверяем освобождение ставок и резервов.
    expect(await questManager.activeStakes()).to.equal(0n);
    expect(await questManager.reservedRewards()).to.equal(0n);
    expect(await questManager.freeTreasury()).to.equal(treasuryAfterFailure);

    //сценарий №4. Отсутствие большинства голосов.

    //переходим на следующие сутки для обновления лимита голосований.
    await networkHelpers.time.increase(86400);

    //создаём новый квест.
    const expired = await createQuest("Пройти 10000 шагов", 0);

    //проверяем списание ставки.
    expect(await goldToken.balanceOf(player.address)).to.equal(
      ethers.parseEther("64"),
    );

    //отправляем доказательство выполнения.
    await questManager
      .connect(player)
      .submitProof(expired.id, "https://example.com/proofs/steps");

    //первый судья голосует за.
    await questManager.connect(judge1).vote(expired.id, true);

    //второй судья голосует против.
    await questManager.connect(judge2).vote(expired.id, false);

    //третий судья не голосует.

    //проверяем отсутствие большинства.
    const pendingQuest = await questManager.getQuest(expired.id);

    expect(pendingQuest.status).to.equal(1n);
    expect(pendingQuest.votesFor).to.equal(1n);
    expect(pendingQuest.votesAgainst).to.equal(1n);

    //проверяем, что третий судья действительно не голосовал.
    expect(await questManager.hasVoted(expired.id, judge3.address)).to.equal(
      false,
    );

    //сохраняем характеристики молчавшего судьи.
    const [judgeXPBefore, judgeLevelBefore, judgeHPBefore] =
      await guildRewards.getStats(judge3.address);

    expect(judgeXPBefore).to.equal(100n);
    expect(judgeLevelBefore).to.equal(2n);
    expect(judgeHPBefore).to.equal(100n);

    //проверяем невозможность досрочной финализации.
    await expect(
      questManager.finalizeQuest(expired.id),
    ).to.be.revertedWithCustomError(questManager, "VotingDeadlineNotPassed");

    //получаем продолжительность голосования из контракта.
    const votingPeriod = await questManager.VOTING_PERIOD();

    //перематываем время за пределы срока голосования.
    await networkHelpers.time.increaseTo(
      BigInt(expired.deadline) + votingPeriod + 1n,
    );

    //завершаем квест после окончания срока голосования.
    const expiredTx = await questManager.finalizeQuest(expired.id);

    //проверяем событие истечения срока голосования.
    await expect(expiredTx)
      .to.emit(questManager, "QuestExpired")
      .withArgs(expired.id, stake, [judge3.address]);

    //проверяем отсутствие события обычного завершения квеста.
    await expect(expiredTx).not.to.emit(questManager, "QuestResolved");

    //проверяем отсутствие выдачи NFT.
    await expect(expiredTx).not.to.emit(guildRewards, "ItemAwarded");

    //проверяем применение штрафа к молчавшему судье.
    //на втором уровне штраф округляется до 0 XP.
    await expect(expiredTx)
      .to.emit(guildRewards, "StatsChanged")
      .withArgs(
        judge3.address,
        judgeXPBefore,
        judgeXPBefore,
        judgeHPBefore,
        judgeHPBefore,
        judgeLevelBefore,
        judgeLevelBefore,
      );

    //получаем информацию о завершённом квесте.
    const expiredQuest = await questManager.getQuest(expired.id);

    //проверяем итоговый статус Expired.
    expect(expiredQuest.status).to.equal(4n);

    //проверяем сохранение результатов голосования.
    expect(expiredQuest.votesFor).to.equal(1n);
    expect(expiredQuest.votesAgainst).to.equal(1n);

    //проверяем полный возврат ставки без бонуса.
    expect(await goldToken.balanceOf(player.address)).to.equal(
      ethers.parseEther("94"),
    );

    //проверяем отсутствие дополнительных выплат судьям.
    expect(await goldToken.balanceOf(judge1.address)).to.equal(
      totalJudgeReward,
    );

    expect(await goldToken.balanceOf(judge2.address)).to.equal(
      totalJudgeReward,
    );

    expect(await goldToken.balanceOf(judge3.address)).to.equal(0n);

    //получаем характеристики игрока после финализации.
    const [expiredXP, expiredLevel, expiredHP] = await guildRewards.getStats(
      player.address,
    );

    //проверяем отсутствие штрафа и награды игроку.
    expect(expiredXP).to.equal(failedXP);
    expect(expiredLevel).to.equal(failedLevel);
    expect(expiredHP).to.equal(failedHP);

    //проверяем освобождение активных ставок и резервов.
    expect(await questManager.activeStakes()).to.equal(0n);
    expect(await questManager.reservedRewards()).to.equal(0n);

    //проверяем неизменность казны после возврата ставки.
    expect(await questManager.freeTreasury()).to.equal(treasuryAfterFailure);

    //итоговая проверка экономики за весь игровой цикл.

    //количество успешно выполненных квестов.
    const successfulQuests = BigInt(trainingWins) + 1n;

    //количество проваленных квестов.
    const failedQuests = 2n;

    //количество квестов с выплатами судьям.
    const questsWithJudgeRewards = successfulQuests + 1n;

    //сумма ставок, поступивших в казну.
    const totalFailedStakes = stake * failedQuests;

    //сумма всех бонусов игроку.
    const totalPlayerBonuses = playerBonus * successfulQuests;

    //сумма выплат двум судьям за каждый оплачиваемый квест.
    const totalJudgePayments = judgeReward * 2n * questsWithJudgeRewards;

    //рассчитываем ожидаемый итоговый баланс казны.
    const expectedFinalTreasury =
      initialTreasury +
      totalFailedStakes -
      totalPlayerBonuses -
      totalJudgePayments;

    //получаем фактический баланс управляющего контракта.
    const finalTreasury = await goldToken.balanceOf(managerAddress);

    //сравниваем расчётный и фактический балансы.
    expect(finalTreasury).to.equal(expectedFinalTreasury);

    //проверяем точную итоговую сумму.
    expect(finalTreasury).to.equal(ethers.parseEther("999946"));

    //проверяем доступность всей оставшейся казны.
    expect(await questManager.freeTreasury()).to.equal(finalTreasury);

    //проверяем отсутствие финансовых обязательств.
    expect(await questManager.activeStakes()).to.equal(0n);
    expect(await questManager.reservedRewards()).to.equal(0n);
  });
});
