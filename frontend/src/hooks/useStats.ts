import { useAccount, useReadContract, useWatchContractEvent } from "wagmi";
import { hardhat, sepolia } from "wagmi/chains";
import { contractAddresses, guildRewardsAbi } from "../config/contracts";

function useGuildRewardsReadOptions() {
  // из кошелька берутся адрес игрока и выбранная сеть
  const { address, chainId } = useAccount();

  // адрес GuildRewards берется из конфига выбранной сети
  const guildRewardsAddress =
    chainId === hardhat.id || chainId === sepolia.id
      ? contractAddresses[chainId].guildRewards
      : undefined;

  return {
    address: guildRewardsAddress,
    abi: guildRewardsAbi,
    chainId,
    // адрес игрока передается в getStats и previewRewards
    args: address ? ([address] as const) : undefined,
    // запросы запускаются, когда известны оба адреса
    enabled: Boolean(address && guildRewardsAddress),
  };
}

export function useStats() {
  const { enabled, ...options } = useGuildRewardsReadOptions();

  // опыт, уровень и здоровье читаются из контракта
  return useReadContract({
    ...options,
    functionName: "getStats",
    query: {
      enabled,
      // сохраняется формат данных для доски квестов
      select: ([xp, level, hp]) => ({ xp, level, hp }),
    },
  });
}

export function usePreviewRewards() {
  const { enabled, ...options } = useGuildRewardsReadOptions();

  // контракт возвращает прогноз награды и штрафа по текущим характеристикам
  return useReadContract({
    ...options,
    functionName: "previewRewards",
    query: {
      enabled,
      // штраф приходит положительным числом
      select: ([rewardXP, penaltyXP]) => ({ rewardXP, penaltyXP }),
    },
  });
}

export function useProgressLimits() {
  // используются тот же контракт и сеть, что и при чтении характеристик
  const { address, abi, chainId, enabled } = useGuildRewardsReadOptions();

  // обе константы читаются с одинаковыми настройками запроса
  const options = {
    address,
    abi,
    chainId,
    // константы не меняются, поэтому результат сохраняется в кеше
    query: { enabled, staleTime: Infinity },
  };

  // XP_PER_LEVEL задает ширину шкалы опыта внутри одного уровня
  const xpLimit = useReadContract({
    ...options,
    functionName: "XP_PER_LEVEL",
  });

  // MAX_HP задает верхнее значение шкалы здоровья
  const hpLimit = useReadContract({
    ...options,
    functionName: "MAX_HP",
  });

  // профиль получает пределы шкал и общие состояния двух запросов
  return {
    xpPerLevel: xpLimit.data,
    maxHp: hpLimit.data,
    isLoading: xpLimit.isLoading || hpLimit.isLoading,
    isError: xpLimit.isError || hpLimit.isError,
  };
}

export function useWatchPlayerStats(onStatsChanged: () => void) {
  const { address, abi, chainId, args, enabled } = useGuildRewardsReadOptions();

  // из параметров запроса берется адрес подключенного игрока
  const player = args?.[0];

  // отслеживаются только изменения характеристик текущего игрока
  useWatchContractEvent({
    address,
    abi,
    chainId,
    eventName: "StatsChanged",
    args: player ? { player } : undefined,
    enabled,
    onLogs: onStatsChanged,
  });
}
