import { isAddress, parseAbi, type Abi, type Address } from "viem";
import { hardhat, sepolia } from "wagmi/chains";

type ContractChainId = typeof hardhat.id | typeof sepolia.id;

type ContractAddresses = {
  questManager: Address | undefined;
  goldToken: Address | undefined;
  guildRewards: Address | undefined;
};

const hardhatGoldTokenAddress: unknown = import.meta.env
  .VITE_HARDHAT_GOLD_TOKEN_ADDRESS;

// адреса заполняются после деплоя отдельно для каждой сети
export const contractAddresses: Record<ContractChainId, ContractAddresses> = {
  [hardhat.id]: {
    questManager: undefined,
    goldToken:
      typeof hardhatGoldTokenAddress === "string" &&
      isAddress(hardhatGoldTokenAddress)
        ? hardhatGoldTokenAddress
        : undefined,
    guildRewards: undefined,
  },
  [sepolia.id]: {
    questManager: undefined,
    goldToken: undefined,
    guildRewards: undefined,
  },
};

// структура, функции, события и ошибки из IQuestManager
export const questManagerAbi = parseAbi([
  "struct Quest { address player; string description; uint256 stake; uint256 deadline; address[] judges; string proofURI; uint256 votesFor; uint256 votesAgainst; uint8 status; uint8 category; }",
  "function createQuest(string description, uint256 stake, uint256 deadline, address[] judges, uint8 category) returns (uint256 questId)",
  "function submitProof(uint256 questId, string proofURI)",
  "function vote(uint256 questId, bool support)",
  "function finalizeQuest(uint256 questId)",
  "function getQuest(uint256 questId) view returns (Quest quest)",
  "function getQuestsByPlayer(address player) view returns (uint256[] questIds)",
  "function getQuestsByJudge(address judge) view returns (uint256[] questIds)",
  "function VOTING_PERIOD() view returns (uint256)",

  "event QuestCreated(uint256 indexed questId, address indexed player, uint256 stake, uint256 deadline, uint8 category)",
  "event ProofSubmitted(uint256 indexed questId, string proofURI)",
  "event Voted(uint256 indexed questId, address indexed judge, bool support)",
  "event QuestResolved(uint256 indexed questId, bool successful)",

  "error QuestNotFound()",
  "error WrongStatus(uint8 currentStatus)",
  "error InvalidStake()",
  "error InvalidDeadline()",
  "error InvalidJudges()",
  "error DuplicateJudge(address judge)",
  "error PlayerCannotBeJudge()",
  "error NotQuestCreator()",
  "error NotJudge()",
  "error AlreadyVoted()",
  "error EmptyDescription()",
  "error EmptyProofURI()",
  "error ProofDeadlinePassed()",
  "error VotingDeadlineNotPassed()",
  "error InsufficientBalance()",
  "error InsufficientTreasury()",
]);

// вызовы GoldToken для баланса, разрешения на списание и выдачи GOLD
export const goldTokenAbi = parseAbi([
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function faucet()",
  "function nextClaimTime(address account) view returns (uint256)",
]);

// ABI появится после согласования интерфейса GuildRewards
export const guildRewardsAbi: Abi = [];
