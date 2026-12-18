import { isAddress, type Address } from "viem";
import { hardhat, sepolia } from "wagmi/chains";

// ABI автоматически экспортируются из Hardhat.
export { goldTokenAbi } from "./generated/GoldToken";
export { guildRewardsAbi } from "./generated/GuildRewards";
export { questManagerAbi } from "./generated/QuestManager";

type ContractChainId = typeof hardhat.id | typeof sepolia.id;

type ContractAddresses = {
  questManager: Address | undefined;
  goldToken: Address | undefined;
  guildRewards: Address | undefined;
};

type Deployment = {
  chainId: number;
  goldToken: string;
  guildRewards: string;
  questManager: string;
};

// Загружаем локальные адреса при наличии файла деплоя.
const deployments = import.meta.glob<Deployment>("./generated/*.json", {
  eager: true,
  import: "default",
});

const deployment = deployments["./generated/addresses.json"];

// Проверяем принадлежность адресов локальной сети.
const local = deployment?.chainId === hardhat.id ? deployment : undefined;

// Проверяем корректность адреса контракта.
function validateAddress(value: unknown): Address | undefined {
  return typeof value === "string" && isAddress(value) ? value : undefined;
}

// Запасной источник адреса GoldToken.
const fallbackGoldToken = validateAddress(
  import.meta.env.VITE_HARDHAT_GOLD_TOKEN_ADDRESS,
);

// Адреса контрактов для каждой сети.
export const contractAddresses: Record<ContractChainId, ContractAddresses> = {
  [hardhat.id]: {
    questManager: validateAddress(local?.questManager),
    goldToken: validateAddress(local?.goldToken) ?? fallbackGoldToken,
    guildRewards: validateAddress(local?.guildRewards),
  },

  [sepolia.id]: {
    questManager: undefined,
    goldToken: undefined,
    guildRewards: undefined,
  },
};
