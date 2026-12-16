// ВСПОМОГАТЕЛЬНЫЙ СКРИПТ ДЛЯ ПРОВЕРКИ БАЛАНСА КАЗНЫ QuestManager
import { network } from "hardhat";

async function main() {
    const { ethers } = await network.create();

    const goldTokenAddress =
        "0x5FbDB2315678afecb367f032d93F642f64180aa3";

    const questManagerAddress =
        "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0";

    // Получаем экземпляры контрактов.
    const gold = await ethers.getContractAt(
        "GoldToken",
        goldTokenAddress
    );

    const questManager = await ethers.getContractAt(
        "QuestManager",
        questManagerAddress
    );

    // 1. Проверяем фактический баланс QuestManager.
    const balance = await gold.balanceOf(questManagerAddress);

    console.log(
        "QuestManager treasury:",
        ethers.formatEther(balance),
        "GOLD"
    );

    // 2. Проверяем свободную казну.
    const freeTreasury = await questManager.freeTreasury();

    console.log(
        "Free treasury:",
        ethers.formatEther(freeTreasury),
        "GOLD"
    );
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
