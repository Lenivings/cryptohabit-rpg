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

  it("QuestManager успешно выдаёт NFT игроку", async function () {
    const { ethers } = await network.create();

    const [, player] = await ethers.getSigners();

    const guildRewards = await ethers.deployContract("GuildRewards", [
      "http://localhost:5173/metadata/",
    ]);

    const mockManager = await ethers.deployContract("MockQuestManager", [
      await guildRewards.getAddress(),
    ]);

    //назначаем управляющий контракт
    await guildRewards.setQuestManager(await mockManager.getAddress());

    //проверяем отсутствие предмета
    expect(await guildRewards.balanceOf(player.address, 1)).to.equal(0n);

    //выдаём награду и проверяем событие
    await expect(mockManager.rewardPlayer(player.address, 1, 0))
      .to.emit(guildRewards, "ItemAwarded")
      .withArgs(player.address, 1, 1);

    //проверяем получение предмета
    expect(await guildRewards.balanceOf(player.address, 1)).to.equal(1n);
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
});
