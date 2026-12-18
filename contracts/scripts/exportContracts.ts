import { network, artifacts } from "hardhat";
import { readFile, writeFile, mkdir } from "node:fs/promises";

async function main() {
  const { ethers } = await network.create();

  //получаем идентификатор текущей сети.
  const { chainId } = await ethers.provider.getNetwork();

  //экспорт предназначен для локальной сети Hardhat.
  if (chainId !== 31337n) {
    throw new Error("Необходимо использовать локальную сеть Hardhat");
  }

  //получаем путь к результатам деплоя Ignition.
  const deploymentPath = new URL(
    `../ignition/deployments/chain-${chainId}/deployed_addresses.json`,
    import.meta.url,
  );

  //загружаем адреса контрактов.
  const deployedAddresses: Record<string, string> = JSON.parse(
    await readFile(deploymentPath, "utf8"),
  );

  //формируем объект адресов для фронтенда.
  const addresses = {
    goldToken: deployedAddresses["GoldTokenModule#GoldToken"],
    guildRewards: deployedAddresses["GameModule#GuildRewards"],
    questManager: deployedAddresses["GameModule#QuestManager"],
  };

  //проверяем корректность каждого адреса.
  for (const [name, address] of Object.entries(addresses)) {
    if (!ethers.isAddress(address) || address === ethers.ZeroAddress) {
      throw new Error(`Некорректный адрес контракта ${name}`);
    }

    //проверяем наличие контракта в текущей сети.
    const code = await ethers.provider.getCode(address);

    if (code === "0x") {
      throw new Error(`Контракт ${name} не развёрнут по адресу ${address}`);
    }
  }

  console.log("Адреса контрактов успешно загружены:");
  console.log(addresses);
  //получаем артефакты скомпилированных контрактов.
  const goldTokenArtifact = await artifacts.readArtifact("GoldToken");

  const guildRewardsArtifact = await artifacts.readArtifact("GuildRewards");

  const questManagerArtifact = await artifacts.readArtifact("QuestManager");

  //формируем объект ABI для фронтенда.
  const abis = {
    goldToken: goldTokenArtifact.abi,
    guildRewards: guildRewardsArtifact.abi,
    questManager: questManagerArtifact.abi,
  };

  //проверяем наличие ABI.
  for (const [name, abi] of Object.entries(abis)) {
    if (!abi.length) {
      throw new Error(`ABI контракта ${name} отсутствует`);
    }

    console.log(`${name}: загружено ${abi.length} элементов ABI`);
  }

  //определяем директорию для экспорта во фронтенд.
  const outputDirectory = new URL(
    "../../frontend/src/config/generated/",
    import.meta.url,
  );

  //создаём директорию, если она отсутствует.
  await mkdir(outputDirectory, { recursive: true });

  //записываем адреса контрактов.
  await writeFile(
    new URL("addresses.json", outputDirectory),
    JSON.stringify(
      {
        chainId: Number(chainId),
        ...addresses,
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );

  console.log("Адреса контрактов экспортированы во фронтенд");

  //экспортируем ABI каждого контракта.
  for (const [name, abi] of Object.entries(abis)) {
    const contractName = name.charAt(0).toUpperCase() + name.slice(1);

    const content =
      "// Файл создан автоматически. Не редактировать вручную.\n\n" +
      `export const ${name}Abi = ${JSON.stringify(abi, null, 2)} as const;\n`;

    await writeFile(
      new URL(`${contractName}.ts`, outputDirectory),
      content,
      "utf8",
    );

    console.log(`ABI ${contractName} экспортирован`);
  }

  console.log("Экспорт контрактов успешно завершён");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
