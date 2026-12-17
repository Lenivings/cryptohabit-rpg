import { network } from "hardhat";
import { readFile } from "node:fs/promises";

async function main() {
  const { ethers } = await network.create();

  // Получаем идентификатор текущей сети.
  const { chainId } = await ethers.provider.getNetwork();

  // Загружаем адреса контрактов из результатов деплоя Ignition.
  const addresses = JSON.parse(
    await readFile(
      new URL(
        `../ignition/deployments/chain-${chainId}/deployed_addresses.json`,
        import.meta.url,
      ),
      "utf8",
    ),
  );

  const goldTokenAddress = addresses["GoldTokenModule#GoldToken"];
  const questManagerAddress = addresses["GameModule#QuestManager"];

  // Проверяем наличие адресов.
  if (!goldTokenAddress || !questManagerAddress) {
    throw new Error("Сначала выполните деплой GameModule");
  }

  // Получаем экземпляры контрактов.
  const gold = await ethers.getContractAt("GoldToken", goldTokenAddress);

  const questManager = await ethers.getContractAt(
    "QuestManager",
    questManagerAddress,
  );

  // Получаем аккаунт первоначальной казны.
  const [, treasury] = await ethers.getSigners();

  // Проверяем балансы.
  const balance = await gold.balanceOf(questManagerAddress);
  const freeTreasury = await questManager.freeTreasury();
  const remainingBalance = await gold.balanceOf(treasury.address);

  console.log("GoldToken:", goldTokenAddress);
  console.log("QuestManager:", questManagerAddress);

  console.log("QuestManager treasury:", ethers.formatEther(balance), "GOLD");

  console.log("Free treasury:", ethers.formatEther(freeTreasury), "GOLD");

  console.log(
    "Account 1 balance:",
    ethers.formatEther(remainingBalance),
    "GOLD",
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
