import { expect } from "chai";
import { network } from "hardhat";

//обьединяем тесты
describe("GoldToken", function () {
  it("Первый faucet выдаёт 100 GOLD", async function () {
    const { ethers } = await network.create();

    const [player] = await ethers.getSigners();

    const goldToken = await ethers.deployContract("GoldToken");

    await goldToken.connect(player).faucet();

    expect(await goldToken.balanceOf(player.address)).to.equal(
      ethers.parseEther("100"),
    );
  });

  it("Повторный faucet в течение суток возвращает ошибку", async function () {
    const { ethers } = await network.create();

    const [player] = await ethers.getSigners();

    const goldToken = await ethers.deployContract("GoldToken");

    //первая выдача
    await goldToken.connect(player).faucet();

    //попытка повторной выдачи
    await expect(goldToken.connect(player).faucet()).to.be.revertedWith(
      "Faucet: wait 24 hours",
    );
  });

  it("Через 24 часа можно снова получить 100 GOLD", async function () {
    const { ethers, networkHelpers } = await network.create();

    const [player] = await ethers.getSigners();

    const goldToken = await ethers.deployContract("GoldToken");

    //первая выдача
    await goldToken.connect(player).faucet();

    //получаем время последнего блока
    const currentTime = await networkHelpers.time.latest();

    // Устанавливаем время следующего блока через 24 часа
    await networkHelpers.time.setNextBlockTimestamp(currentTime + 86400);

    //повторная выдача
    await goldToken.connect(player).faucet();

    //проверяем итоговый баланс
    expect(await goldToken.balanceOf(player.address)).to.equal(
      ethers.parseEther("200"),
    );
  });

  it("Burn уменьшает баланс и общее количество токенов", async function () {
    const { ethers } = await network.create();

    const [player] = await ethers.getSigners();

    const goldToken = await ethers.deployContract("GoldToken");

    //получаем 100 GOLD
    await goldToken.connect(player).faucet();

    //сжигаем 30 GOLD
    await goldToken.connect(player).burn(ethers.parseEther("30"));

    //проверяем баланс игрока
    expect(await goldToken.balanceOf(player.address)).to.equal(
      ethers.parseEther("70"),
    );

    //проверяем общее количество токенов
    expect(await goldToken.totalSupply()).to.equal(ethers.parseEther("70"));
  });

  it("Approve и transferFrom работают корректно", async function () {
    const { ethers } = await network.create();

    const [player, spender] = await ethers.getSigners();

    const goldToken = await ethers.deployContract("GoldToken");

    //получаем 100 GOLD
    await goldToken.connect(player).faucet();

    //разрешаем списать 30 GOLD
    await goldToken
      .connect(player)
      .approve(spender.address, ethers.parseEther("30"));

    //проверяем размер разрешения
    expect(await goldToken.allowance(player.address, spender.address)).to.equal(
      ethers.parseEther("30"),
    );

    //списываем токены по разрешению
    await goldToken
      .connect(spender)
      .transferFrom(player.address, spender.address, ethers.parseEther("30"));

    //проверяем баланс игрока
    expect(await goldToken.balanceOf(player.address)).to.equal(
      ethers.parseEther("70"),
    );

    //проверяем баланс получателя
    expect(await goldToken.balanceOf(spender.address)).to.equal(
      ethers.parseEther("30"),
    );

    //проверяем остаток разрешения
    expect(await goldToken.allowance(player.address, spender.address)).to.equal(
      0n,
    );
  });
});
