import { network } from "hardhat";
import { readFile } from "node:fs/promises";

async function main() {
  const { ethers, networkHelpers, networkName } = await network.create();

  const { chainId } = await ethers.provider.getNetwork();

  //разрешаем запуск только на локальной ноде.
  if (networkName !== "localhost" || chainId !== 31337n) {
    throw new Error("Seed разрешён только в локальной сети Hardhat");
  }

  //загружаем адреса контрактов.
  const addresses = JSON.parse(
    await readFile(
      new URL(
        `../ignition/deployments/chain-${chainId}/deployed_addresses.json`,
        import.meta.url,
      ),
      "utf8",
    ),
  );

  //получаем экземпляры контрактов.
  const goldToken = await ethers.getContractAt(
    "GoldToken",
    addresses["GoldTokenModule#GoldToken"],
  );

  const questManager = await ethers.getContractAt(
    "QuestManager",
    addresses["GameModule#QuestManager"],
  );

  //предотвращаем повторную раздачу GOLD при существующих квестах.
  if ((await questManager.nextQuestId()) !== 1n) {
    throw new Error("Раздачу GOLD необходимо выполнить до создания квестов");
  }

  //получаем аккаунты №2–6.
  const accounts = await ethers.getSigners();
  const players = accounts.slice(2, 7);

  if (players.length !== 5) {
    throw new Error("Недостаточно тестовых аккаунтов");
  }

  const targetBalance = ethers.parseEther("1000");
  const faucetAmount = await goldToken.FAUCET_AMOUNT();

  console.log("Начинаем раздачу GOLD");

  //пополняем балансы игроков без перемотки времени блокчейна.
  for (const player of players) {
    //получаем текущий баланс игрока.
    const balance = await goldToken.balanceOf(player.address);

    //рассчитываем недостающее количество GOLD.
    const missing = targetBalance - balance;

    //проверяем возможность точного пополнения баланса.
    if (missing < 0n || missing % faucetAmount !== 0n) {
      throw new Error("Баланс нельзя довести ровно до 1000 GOLD");
    }

    //используем временные кошельки для получения GOLD.
    for (let amount = 0n; amount < missing; amount += faucetAmount) {
      //создаём временный тестовый кошелёк.
      const donor = ethers.Wallet.createRandom().connect(ethers.provider);

      //начисляем тестовый ETH для оплаты транзакций.
      await networkHelpers.setBalance(donor.address, ethers.parseEther("1"));

      //подключаем временный кошелёк к контракту.
      const token = goldToken.connect(donor);

      //получаем 100 GOLD через faucet.
      await (await token.faucet()).wait();

      //переводим полученные GOLD игроку.
      await (await token.transfer(player.address, faucetAmount)).wait();
    }
  }

  //проверяем итоговые балансы.
  console.log("Итоговые балансы:");

  for (const [index, player] of players.entries()) {
    const balance = await goldToken.balanceOf(player.address);

    if (balance !== targetBalance) {
      throw new Error(`Некорректный баланс Account #${index + 2}`);
    }

    console.log(`Account #${index + 2}: ${ethers.formatEther(balance)} GOLD`);
  }

  //определяем демонстрационных игроков.
  const player1 = accounts[2];
  const player2 = accounts[3];

  //получаем первоначальных судей.
  const judges = accounts.slice(4, 7);

  //формируем массив адресов судей.
  const judgeAddresses = judges.map((judge) => judge.address);

  //устанавливаем ставку в 50 GOLD.
  const stake = ethers.parseEther("50");

  //получаем текущее время локального блокчейна.
  const currentTime = await networkHelpers.time.latest();

  //устанавливаем дедлайн через три дня.
  const deadline = currentTime + 3 * 24 * 60 * 60;

  //вспомогательная функция создания демонстрационного квеста.
  async function createDemoQuest(
    player: typeof player1,
    description: string,
    category: number,
  ) {
    //получаем адрес управляющего контракта.
    const managerAddress = await questManager.getAddress();

    //разрешаем списание ставки игрока.
    const approveTx = await goldToken
      .connect(player)
      .approve(managerAddress, stake);

    await approveTx.wait();

    //получаем идентификатор следующего квеста.
    const questId = await questManager.nextQuestId();

    //создаём квест.
    const createTx = await questManager
      .connect(player)
      .createQuest(description, stake, deadline, judgeAddresses, category);

    await createTx.wait();

    console.log(`Создан квест №${questId}: ${description}`);

    return questId;
  }

  //создаём активный квест в сфере спорта.
  const activeQuestId = await createDemoQuest(
    player1,
    "Пробежать 5 километров",
    0, // Sport
  );

  //получаем информацию о созданном квесте.
  const activeQuest = await questManager.getQuest(activeQuestId);

  //проверяем статус Active.
  if (activeQuest.status !== 0n) {
    throw new Error("Квест должен иметь статус Active");
  }

  console.log(`Квест №${activeQuestId} — Active`);

  //создаём квест в сфере учёбы.
  const proofQuestId = await createDemoQuest(
    player2,
    "Прочитать 30 страниц книги",
    1, //study
  );

  //отправляем демонстрационное доказательство выполнения.
  const proofTx = await questManager
    .connect(player2)
    .submitProof(proofQuestId, "https://example.com/proofs/reading");

  await proofTx.wait();

  //получаем обновлённую информацию о квесте.
  const proofQuest = await questManager.getQuest(proofQuestId);

  //проверяем статус ProofSubmitted.
  if (proofQuest.status !== 1n) {
    throw new Error("Квест должен иметь статус ProofSubmitted");
  }

  console.log(`Квест №${proofQuestId} — ProofSubmitted`);

  //вспомогательная функция завершения демонстрационного квеста.
  async function resolveDemoQuest(
    player: typeof player1,
    questId: bigint,
    proofURI: string,
    support: boolean,
  ) {
    //отправляем доказательство выполнения квеста.
    const tx = await questManager
      .connect(player)
      .submitProof(questId, proofURI);

    await tx.wait();

    //получаем два голоса для достижения большинства.
    for (const judge of judges.slice(0, 2)) {
      const voteTx = await questManager.connect(judge).vote(questId, support);

      await voteTx.wait();
    }

    //получаем итоговое состояние квеста.
    const quest = await questManager.getQuest(questId);

    //определяем ожидаемый статус.
    const expectedStatus = support ? 2n : 3n;

    //проверяем правильность завершения квеста.
    if (quest.status !== expectedStatus) {
      throw new Error(`Некорректный статус квеста №${questId}`);
    }

    console.log(`Квест №${questId} — ${support ? "Completed" : "Failed"}`);
  }

  //создаём квест в сфере программирования.
  const completedQuestId = await createDemoQuest(
    player1,
    "Решить 5 задач по программированию",
    2, // Code
  );

  //судьи подтверждают выполнение квеста.
  await resolveDemoQuest(
    player1,
    completedQuestId,
    "https://example.com/proofs/code",
    true,
  );

  //создаём квест в сфере режима дня.
  const failedQuestId = await createDemoQuest(
    player2,
    "Лечь спать до 23:00",
    3, // Routine
  );

  //судьи отклоняют выполнение квеста.
  await resolveDemoQuest(
    player2,
    failedQuestId,
    "https://example.com/proofs/sleep",
    false,
  );

  console.log("Демонстрационные квесты успешно созданы");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
