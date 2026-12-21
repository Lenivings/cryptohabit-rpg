import { expect } from "chai";
import { network } from "hardhat";

describe("GuildRewards", function () {
  it("URI возвращает правильный путь к метаданным предмета", async function () {
    const { ethers } = await network.create();

    const baseURI = "http://localhost:5173/metadata/";

    const guildRewards = await ethers.deployContract("GuildRewards", [baseURI]);

    //проверяем обычный предмет
    expect(await guildRewards.uri(1)).to.equal(
      "http://localhost:5173/metadata/1.json",
    );

    //проверяем редкий предмет
    expect(await guildRewards.uri(15)).to.equal(
      "http://localhost:5173/metadata/15.json",
    );

    //проверяем эпический предмет
    expect(await guildRewards.uri(20)).to.equal(
      "http://localhost:5173/metadata/20.json",
    );

    expect(await guildRewards.uri(7)).to.equal(
      "http://localhost:5173/metadata/7.json",
    );
  });

  it("Обычный игрок не может выпустить NFT", async function () {
    const { ethers } = await network.create();

    const [deployer, player] = await ethers.getSigners();

    const guildRewards = await ethers.deployContract("GuildRewards", [
      "http://localhost:5173/metadata/",
    ]);

    //получаем идентификатор роли QuestManager
    const role = await guildRewards.QUEST_MANAGER_ROLE();

    //игрок пытается самостоятельно получить награду
    await expect(
      guildRewards.connect(player).rewardPlayer(player.address, 1, 0),
    )
      .to.be.revertedWithCustomError(
        guildRewards,
        "AccessControlUnauthorizedAccount",
      )
      .withArgs(player.address, role);

    //проверяем, что предмет не был выпущен
    expect(await guildRewards.balanceOf(player.address, 1)).to.equal(0n);
  });

  it("Новый игрок имеет 0 XP, 1 уровень и 100 HP", async function () {
    const { ethers } = await network.create();

    const [, player] = await ethers.getSigners();

    const guildRewards = await ethers.deployContract("GuildRewards", [
      "http://localhost:5173/metadata/",
    ]);

    //получаем характеристики игрока
    const [xp, level, hp] = await guildRewards.getStats(player.address);

    //проверяем начальные значения
    expect(xp).to.equal(0n);
    expect(level).to.equal(1n);
    expect(hp).to.equal(100n);
  });

  it("Посторонний пользователь не может назначить QuestManager", async function () {
    const { ethers } = await network.create();

    const [, player] = await ethers.getSigners();

    const guildRewards = await ethers.deployContract("GuildRewards", [
      "http://localhost:5173/metadata/",
    ]);

    //игрок пытается назначить управляющий контракт
    await expect(
      guildRewards
        .connect(player)
        .setQuestManager(await guildRewards.getAddress()),
    ).to.be.revertedWith("Only deployer");

    //проверяем, что управляющий контракт не установлен
    expect(await guildRewards.questManager()).to.equal(ethers.ZeroAddress);
  });

  it("Нельзя назначить обычный кошелёк вместо QuestManager", async function () {
    const { ethers } = await network.create();

    const [deployer, player] = await ethers.getSigners();

    const guildRewards = await ethers.deployContract("GuildRewards", [
      "http://localhost:5173/metadata/",
    ]);

    //создатель пытается назначить обычный кошелёк
    await expect(
      guildRewards.connect(deployer).setQuestManager(player.address),
    ).to.be.revertedWith("Invalid contract");

    //проверяем отсутствие назначения
    expect(await guildRewards.questManager()).to.equal(ethers.ZeroAddress);
  });

  it("Нельзя повторно назначить QuestManager", async function () {
    const { ethers } = await network.create();

    const guildRewards = await ethers.deployContract("GuildRewards", [
      "http://localhost:5173/metadata/",
    ]);

    //разворачиваем тестовый QuestManager
    const mockManager = await ethers.deployContract("MockQuestManager", [
      await guildRewards.getAddress(),
    ]);

    const managerAddress = await mockManager.getAddress();

    //первоначальное назначение
    await guildRewards.setQuestManager(managerAddress);

    //проверяем назначенный адрес
    expect(await guildRewards.questManager()).to.equal(managerAddress);

    //проверяем наличие роли
    const role = await guildRewards.QUEST_MANAGER_ROLE();

    expect(await guildRewards.hasRole(role, managerAddress)).to.equal(true);

    //повторная попытка назначения
    await expect(
      guildRewards.setQuestManager(managerAddress),
    ).to.be.revertedWith("Already configured");
  });

  it("Выдаётся предмет нужной редкости и сферы", async function () {
    const { ethers, networkHelpers } = await network.create();

    const [, player] = await ethers.getSigners();

    const guildRewards = await ethers.deployContract("GuildRewards", [
      "http://localhost:5173/metadata/",
    ]);

    const mockManager = await ethers.deployContract("MockQuestManager", [
      await guildRewards.getAddress(),
    ]);

    await guildRewards.setQuestManager(await mockManager.getAddress());

    //фиксируем значение случайности следующего блока
    await networkHelpers.setPrevRandao(156n);

    //квест №1, категория Sport, редкость Rare
    await expect(mockManager.rewardPlayer(player.address, 1, 0))
      .to.emit(guildRewards, "ItemAwarded")
      .withArgs(player.address, 16, 1);

    //проверяем получение Энергоядра
    expect(await guildRewards.balanceOf(player.address, 16)).to.equal(1n);
  });

  it("При пустом пуле выбирается предмет той же редкости", async function () {
    const { ethers, networkHelpers } = await network.create();

    const [, player] = await ethers.getSigners();

    const guildRewards = await ethers.deployContract("GuildRewards", [
      "http://localhost:5173/metadata/",
    ]);

    const mockManager = await ethers.deployContract("MockQuestManager", [
      await guildRewards.getAddress(),
    ]);

    await guildRewards.setQuestManager(await mockManager.getAddress());

    //фиксируем выпадение редкого предмета
    await networkHelpers.setPrevRandao(6n);

    //квест №2, категория Study
    await expect(mockManager.rewardPlayer(player.address, 2, 1))
      .to.emit(guildRewards, "ItemAwarded")
      .withArgs(player.address, 11, 2);

    //проверяем получение Неонового клинка
    expect(await guildRewards.balanceOf(player.address, 11)).to.equal(1n);
  });

  it("Владелец может изменить базовый URI", async function () {
    const { ethers } = await network.create();

    const [deployer] = await ethers.getSigners();

    const guildRewards = await ethers.deployContract("GuildRewards", [
      "http://localhost:5173/metadata/",
    ]);

    const newURI = "https://example.com/metadata/";

    //изменяем URI и проверяем событие
    await expect(guildRewards.connect(deployer).setBaseURI(newURI))
      .to.emit(guildRewards, "BaseURIUpdated")
      .withArgs(newURI);

    //проверяем обновлённые ссылки
    expect(await guildRewards.uri(1)).to.equal(
      "https://example.com/metadata/1.json",
    );

    expect(await guildRewards.uri(20)).to.equal(
      "https://example.com/metadata/20.json",
    );
  });

  it("Посторонний пользователь не может изменить URI", async function () {
    const { ethers } = await network.create();

    const [, player] = await ethers.getSigners();

    const baseURI = "http://localhost:5173/metadata/";

    const guildRewards = await ethers.deployContract("GuildRewards", [baseURI]);

    //попытка изменить URI чужим аккаунтом
    await expect(
      guildRewards.connect(player).setBaseURI("https://example.com/metadata/"),
    ).to.be.revertedWith("Only deployer");

    //проверяем, что исходный URI сохранился
    expect(await guildRewards.uri(1)).to.equal(
      "http://localhost:5173/metadata/1.json",
    );
  });

  it("Некорректный URI отклоняется при деплое и изменении", async function () {
    const { ethers } = await network.create();

    //пустой URI при деплое
    await expect(
      ethers.deployContract("GuildRewards", [""]),
    ).to.be.revertedWith("Empty URI");

    //отсутствует завершающий слеш
    await expect(
      ethers.deployContract("GuildRewards", ["http://localhost:5173/metadata"]),
    ).to.be.revertedWith("Missing trailing slash");

    const guildRewards = await ethers.deployContract("GuildRewards", [
      "http://localhost:5173/metadata/",
    ]);

    //пустой URI при изменении
    await expect(guildRewards.setBaseURI("")).to.be.revertedWith("Empty URI");

    //отсутствует завершающий слеш при изменении
    await expect(
      guildRewards.setBaseURI("https://example.com/metadata"),
    ).to.be.revertedWith("Missing trailing slash");
  });

  it("Успешный квест на первом уровне даёт 49 XP", async function () {
    const { ethers } = await network.create();

    const [, player] = await ethers.getSigners();

    const guildRewards = await ethers.deployContract("GuildRewards", [
      "http://localhost:5173/metadata/",
    ]);

    const mockManager = await ethers.deployContract("MockQuestManager", [
      await guildRewards.getAddress(),
    ]);

    await guildRewards.setQuestManager(await mockManager.getAddress());

    //успешно выполняем квест и проверяем событие
    await expect(mockManager.rewardPlayer(player.address, 1, 0))
      .to.emit(guildRewards, "StatsChanged")
      .withArgs(player.address, 0n, 49n, 100n, 100n, 1n, 1n);

    //получаем обновлённые характеристики
    const [xp, level, hp] = await guildRewards.getStats(player.address);

    expect(xp).to.equal(49n);
    expect(level).to.equal(1n);
    expect(hp).to.equal(100n);
  });

  it("Провал на 11 уровне списывает 25 XP и понижает уровень", async function () {
    const { ethers } = await network.create();

    const [, player] = await ethers.getSigners();

    const guildRewards = await ethers.deployContract("GuildRewards", [
      "http://localhost:5173/metadata/",
    ]);

    const mockManager = await ethers.deployContract("MockQuestManager", [
      await guildRewards.getAddress(),
    ]);

    await guildRewards.setQuestManager(await mockManager.getAddress());

    //прокачиваем игрока до 11 уровня
    for (let i = 1; i <= 23; i++) {
      await mockManager.rewardPlayer(player.address, i, 0);
    }

    //проверяем характеристики до провала
    const [oldXP, oldLevel, oldHP] = await guildRewards.getStats(
      player.address,
    );

    expect(oldXP).to.equal(1012n);
    expect(oldLevel).to.equal(11n);
    expect(oldHP).to.equal(100n);

    //проваливаем квест и проверяем событие
    await expect(mockManager.penalizePlayer(player.address))
      .to.emit(guildRewards, "StatsChanged")
      .withArgs(player.address, 1012n, 987n, 100n, 80n, 11n, 10n);

    //проверяем характеристики после провала
    const [xp, level, hp] = await guildRewards.getStats(player.address);

    expect(xp).to.equal(987n);
    expect(level).to.equal(10n);
    expect(hp).to.equal(80n);
  });

  it("При 0 HP успешный квест даёт 1 XP и восстанавливает 10 HP", async function () {
    const { ethers } = await network.create();

    const [, player] = await ethers.getSigners();

    const guildRewards = await ethers.deployContract("GuildRewards", [
      "http://localhost:5173/metadata/",
    ]);

    const mockManager = await ethers.deployContract("MockQuestManager", [
      await guildRewards.getAddress(),
    ]);

    await guildRewards.setQuestManager(await mockManager.getAddress());

    //пять провалов обнуляют здоровье
    for (let i = 0; i < 5; i++) {
      await mockManager.penalizePlayer(player.address);
    }

    //проверяем состояние игрока
    const [oldXP, oldLevel, oldHP] = await guildRewards.getStats(
      player.address,
    );

    expect(oldXP).to.equal(0n);
    expect(oldLevel).to.equal(1n);
    expect(oldHP).to.equal(0n);

    //успешно выполняем квест
    await expect(mockManager.rewardPlayer(player.address, 1, 0))
      .to.emit(guildRewards, "StatsChanged")
      .withArgs(player.address, 0n, 1n, 0n, 10n, 1n, 1n);

    //проверяем начисление минимальной награды
    const [xp, level, hp] = await guildRewards.getStats(player.address);

    expect(xp).to.equal(1n);
    expect(level).to.equal(1n);
    expect(hp).to.equal(10n);
  });

  it("Провал при 10 HP оставляет 0 HP без ухода в минус", async function () {
    const { ethers } = await network.create();

    const [, player] = await ethers.getSigners();

    const guildRewards = await ethers.deployContract("GuildRewards", [
      "http://localhost:5173/metadata/",
    ]);

    const mockManager = await ethers.deployContract("MockQuestManager", [
      await guildRewards.getAddress(),
    ]);

    await guildRewards.setQuestManager(await mockManager.getAddress());

    //обнуляем здоровье
    for (let i = 0; i < 5; i++) {
      await mockManager.penalizePlayer(player.address);
    }

    //восстанавливаем 10 HP
    await mockManager.rewardPlayer(player.address, 1, 0);

    const [, , oldHP] = await guildRewards.getStats(player.address);

    expect(oldHP).to.equal(10n);

    //получаем штраф в 20 HP
    await mockManager.penalizePlayer(player.address);

    const [xp, level, hp] = await guildRewards.getStats(player.address);

    expect(xp).to.equal(1n);
    expect(level).to.equal(1n);
    expect(hp).to.equal(0n);

    //повторный штраф при нулевом здоровье
    await mockManager.penalizePlayer(player.address);

    const [, , finalHP] = await guildRewards.getStats(player.address);

    expect(finalHP).to.equal(0n);
  });

  it("Посторонний пользователь не может штрафовать игрока", async function () {
    const { ethers } = await network.create();

    const [, player, attacker] = await ethers.getSigners();

    const guildRewards = await ethers.deployContract("GuildRewards", [
      "http://localhost:5173/metadata/",
    ]);

    const role = await guildRewards.QUEST_MANAGER_ROLE();

    //посторонний пользователь пытается оштрафовать игрока
    await expect(guildRewards.connect(attacker).penalizePlayer(player.address))
      .to.be.revertedWithCustomError(
        guildRewards,
        "AccessControlUnauthorizedAccount",
      )
      .withArgs(attacker.address, role);

    //проверяем, что характеристики не изменились
    const [xp, level, hp] = await guildRewards.getStats(player.address);

    expect(xp).to.equal(0n);
    expect(level).to.equal(1n);
    expect(hp).to.equal(100n);
  });

  it("previewRewards учитывает текущее HP и совпадает с наградой", async function () {
    const { ethers } = await network.create();

    const [, player] = await ethers.getSigners();

    const guildRewards = await ethers.deployContract("GuildRewards", [
      "http://localhost:5173/metadata/",
    ]);

    const mockManager = await ethers.deployContract("MockQuestManager", [
      await guildRewards.getAddress(),
    ]);

    await guildRewards.setQuestManager(await mockManager.getAddress());

    //проверяем награду при полном здоровье
    const [fullReward] = await guildRewards.previewRewards(player.address);

    expect(fullReward).to.equal(49n);

    //снижаем здоровье до 80 HP
    await mockManager.penalizePlayer(player.address);

    const [oldXP, , oldHP] = await guildRewards.getStats(player.address);

    expect(oldHP).to.equal(80n);

    //получаем предварительный расчёт награды
    const [rewardXP] = await guildRewards.previewRewards(player.address);

    expect(rewardXP).to.equal(39n);

    //выполняем квест
    await mockManager.rewardPlayer(player.address, 1, 0);

    const [newXP, , newHP] = await guildRewards.getStats(player.address);

    //сравниваем прогноз с фактической наградой
    expect(newXP - oldXP).to.equal(rewardXP);
    expect(newHP).to.equal(90n);
  });

  it("previewRewards совпадает со штрафом независимо от HP", async function () {
    const { ethers } = await network.create();

    const [, player] = await ethers.getSigners();

    const guildRewards = await ethers.deployContract("GuildRewards", [
      "http://localhost:5173/metadata/",
    ]);

    const mockManager = await ethers.deployContract("MockQuestManager", [
      await guildRewards.getAddress(),
    ]);

    await guildRewards.setQuestManager(await mockManager.getAddress());

    //прокачиваем игрока до 11 уровня
    for (let i = 1; i <= 24; i++) {
      await mockManager.rewardPlayer(player.address, i, 0);
    }

    //получаем размер штрафа при 100 HP
    const [, fullPenalty] = await guildRewards.previewRewards(player.address);

    expect(fullPenalty).to.equal(25n);

    //снижаем здоровье до 80 HP
    await mockManager.penalizePlayer(player.address);

    const [oldXP, oldLevel, oldHP] = await guildRewards.getStats(
      player.address,
    );

    expect(oldXP).to.equal(1012n);
    expect(oldLevel).to.equal(11n);
    expect(oldHP).to.equal(80n);

    //проверяем независимость штрафа от здоровья
    const [, penaltyXP] = await guildRewards.previewRewards(player.address);

    expect(penaltyXP).to.equal(fullPenalty);

    //проваливаем ещё один квест
    await mockManager.penalizePlayer(player.address);

    const [newXP, newLevel, newHP] = await guildRewards.getStats(
      player.address,
    );

    //сравниваем прогноз с фактическим штрафом
    expect(oldXP - newXP).to.equal(penaltyXP);
    expect(newXP).to.equal(987n);
    expect(newLevel).to.equal(10n);
    expect(newHP).to.equal(60n);
  });

  describe("penalizeJudge", function () {
    //подготавливаем окружение для тестирования штрафов судей.
    async function deployFixture() {
      const { ethers } = await network.create();

      //получаем тестовые аккаунты.
      const [deployer, judge, attacker] = await ethers.getSigners();

      //разворачиваем контракт наград.
      const guildRewards = await ethers.deployContract("GuildRewards", [
        "http://localhost:5173/metadata/",
      ]);

      //разворачиваем тестовый QuestManager.
      const mockManager = await ethers.deployContract("MockQuestManager", [
        await guildRewards.getAddress(),
      ]);

      //назначаем управляющий контракт.
      await guildRewards.setQuestManager(await mockManager.getAddress());

      return { guildRewards, mockManager, deployer, judge, attacker };
    }

    it("Посторонний пользователь не может штрафовать судью", async function () {
      const { guildRewards, judge, attacker } = await deployFixture();

      //получаем идентификатор роли QuestManager.
      const role = await guildRewards.QUEST_MANAGER_ROLE();

      //посторонний пользователь пытается оштрафовать судью.
      await expect(guildRewards.connect(attacker).penalizeJudge(judge.address))
        .to.be.revertedWithCustomError(
          guildRewards,
          "AccessControlUnauthorizedAccount",
        )
        .withArgs(attacker.address, role);
    });

    it("Штраф судьи не уменьшает XP ниже нуля", async function () {
      const { guildRewards, mockManager, judge } = await deployFixture();

      //получаем первоначальные характеристики судьи.
      const [initialXP, initialLevel, initialHP] = await guildRewards.getStats(
        judge.address,
      );

      expect(initialXP).to.equal(0n);
      expect(initialLevel).to.equal(1n);
      expect(initialHP).to.equal(100n);

      //применяем штраф через управляющий контракт.
      await mockManager.penalizeJudge(judge.address);

      //получаем характеристики после штрафа.
      const [xp, level, hp] = await guildRewards.getStats(judge.address);

      //проверяем отсутствие отрицательного опыта.
      expect(xp).to.equal(0n);

      //проверяем сохранение минимального уровня.
      expect(level).to.equal(1n);

      //проверяем неизменность здоровья.
      expect(hp).to.equal(initialHP);
    });

    it("Штраф судьи корректно рассчитывается на разных уровнях", async function () {
      const { guildRewards, mockManager, judge } = await deployFixture();

      //задаём проверяемые уровни и ожидаемые штрафы.
      const cases = [
        { level: 6n, penalty: 0n },
        { level: 7n, penalty: 1n },
        { level: 11n, penalty: 6n },
      ];

      //начальный идентификатор тренировочного квеста.
      let questId = 1;

      //последовательно проверяем каждый уровень.
      for (const testCase of cases) {
        //прокачиваем судью до необходимого уровня.
        while (
          (await guildRewards.getStats(judge.address))[1] < testCase.level
        ) {
          await mockManager.rewardPlayer(judge.address, questId++, 0);
        }

        //получаем характеристики до штрафа.
        const [oldXP, oldLevel, oldHP] = await guildRewards.getStats(
          judge.address,
        );

        //проверяем достижение нужного уровня.
        expect(oldLevel).to.equal(testCase.level);

        //применяем штраф за отсутствие голоса.
        await mockManager.penalizeJudge(judge.address);

        //получаем характеристики после штрафа.
        const [newXP, , newHP] = await guildRewards.getStats(judge.address);

        //сравниваем фактический штраф с ожидаемым.
        expect(oldXP - newXP).to.equal(testCase.penalty);

        //проверяем неизменность здоровья.
        expect(newHP).to.equal(oldHP);
      }
    });

    it("Штраф судьи понижает уровень при переходе порога XP", async function () {
      const { guildRewards, mockManager, judge } = await deployFixture();

      //прокачиваем судью до 11 уровня.
      for (let i = 1; i <= 23; i++) {
        await mockManager.rewardPlayer(judge.address, i, 0);
      }

      //проверяем характеристики после прокачки.
      const [initialXP, initialLevel, initialHP] = await guildRewards.getStats(
        judge.address,
      );

      expect(initialXP).to.equal(1012n);
      expect(initialLevel).to.equal(11n);
      expect(initialHP).to.equal(100n);

      //применяем два штрафа для достижения границы уровня.
      await mockManager.penalizeJudge(judge.address);
      await mockManager.penalizeJudge(judge.address);

      //проверяем сохранение 11 уровня при 1000 XP.
      const [borderXP, borderLevel] = await guildRewards.getStats(
        judge.address,
      );

      expect(borderXP).to.equal(1000n);
      expect(borderLevel).to.equal(11n);

      //применяем штраф, понижающий уровень судьи.
      await mockManager.penalizeJudge(judge.address);

      //получаем итоговые характеристики.
      const [finalXP, finalLevel, finalHP] = await guildRewards.getStats(
        judge.address,
      );

      //проверяем списание опыта.
      expect(finalXP).to.equal(994n);

      //проверяем понижение уровня.
      expect(finalLevel).to.equal(10n);

      //проверяем неизменность здоровья.
      expect(finalHP).to.equal(initialHP);
    });

    it("Штраф судьи сохраняет HP и испускает StatsChanged", async function () {
      const { guildRewards, mockManager, judge } = await deployFixture();

      //прокачиваем судью до 11 уровня.
      for (let i = 1; i <= 23; i++) {
        await mockManager.rewardPlayer(judge.address, i, 0);
      }

      //имитируем провал личного квеста для снижения HP.
      await mockManager.penalizePlayer(judge.address);

      //получаем характеристики до штрафа судьи.
      const [oldXP, oldLevel, oldHP] = await guildRewards.getStats(
        judge.address,
      );

      expect(oldXP).to.equal(987n);
      expect(oldLevel).to.equal(10n);
      expect(oldHP).to.equal(80n);

      //применяем штраф и проверяем событие изменения характеристик.
      await expect(mockManager.penalizeJudge(judge.address))
        .to.emit(guildRewards, "StatsChanged")
        .withArgs(judge.address, oldXP, 983n, oldHP, oldHP, oldLevel, oldLevel);

      //получаем характеристики после штрафа.
      const [newXP, newLevel, newHP] = await guildRewards.getStats(
        judge.address,
      );

      //проверяем списание 4 XP на 10 уровне.
      expect(oldXP - newXP).to.equal(4n);

      //проверяем сохранение уровня.
      expect(newLevel).to.equal(oldLevel);

      //проверяем сохранение неполного здоровья.
      expect(newHP).to.equal(oldHP);
    });
  });

  //проверка первоначального назначения судей.
  describe("initializeJudges", function () {
    //подготавливаем окружение для каждого теста.
    async function deployFixture() {
      const { ethers } = await network.create();

      //получаем создателя контракта, игрока и трёх судей.
      const [deployer, player, judge1, judge2, judge3] =
        await ethers.getSigners();

      //разворачиваем контракт наград.
      const guildRewards = await ethers.deployContract("GuildRewards", [
        "http://localhost:5173/metadata/",
      ]);

      //формируем массив адресов первоначальных судей.
      const judges: [string, string, string] = [
        judge1.address,
        judge2.address,
        judge3.address,
      ];

      //возвращаем подготовленные данные для тестирования.
      return { ethers, guildRewards, deployer, player, judges };
    }

    it("Посторонний пользователь не может назначить судей", async function () {
      const { guildRewards, player, judges } = await deployFixture();

      //обычный игрок пытается назначить первоначальных судей.
      await expect(
        guildRewards.connect(player).initializeJudges(judges),
      ).to.be.revertedWith("Only deployer");

      //проверяем, что инициализация не произошла.
      expect(await guildRewards.judgesInitialized()).to.equal(false);
    });

    it("Нельзя повторно назначить судей", async function () {
      const { guildRewards, judges } = await deployFixture();

      //выполняем первоначальное назначение судей.
      await guildRewards.initializeJudges(judges);

      //проверяем запрет повторной инициализации.
      await expect(guildRewards.initializeJudges(judges)).to.be.revertedWith(
        "Judges already initialized",
      );
    });

    it("Нельзя назначить судью с нулевым адресом", async function () {
      const { ethers, guildRewards, judges } = await deployFixture();

      //передаём нулевой адрес вместо третьего судьи.
      await expect(
        guildRewards.initializeJudges([
          judges[0],
          judges[1],
          ethers.ZeroAddress,
        ]),
      ).to.be.revertedWith("Invalid judge address");
    });

    it("Нельзя назначить одинаковых судей", async function () {
      const { guildRewards, judges } = await deployFixture();

      //повторно передаём адрес первого судьи вместо третьего.
      await expect(
        guildRewards.initializeJudges([judges[0], judges[1], judges[0]]),
      ).to.be.revertedWith("Duplicate judge");
    });

    it("Нельзя назначить судей после установки QuestManager", async function () {
      const { ethers, guildRewards, judges } = await deployFixture();

      //разворачиваем тестовый контракт QuestManager.
      const mockManager = await ethers.deployContract("MockQuestManager", [
        await guildRewards.getAddress(),
      ]);

      //назначаем управляющий контракт.
      await guildRewards.setQuestManager(await mockManager.getAddress());

      //проверяем запрет назначения судей после настройки QuestManager.
      await expect(guildRewards.initializeJudges(judges)).to.be.revertedWith(
        "QuestManager already configured",
      );
    });
  });
});
