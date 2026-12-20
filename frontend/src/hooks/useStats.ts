import { useAccount, useReadContract, useWatchContractEvent } from "wagmi";
import { hardhat, sepolia } from "wagmi/chains";
import type { Address } from "viem";
import { contractAddresses, guildRewardsAbi } from "../config/contracts";

// общие настройки чтения GuildRewards используются всеми хуками ниже
function useGuildRewardsReadOptions(targetPlayer?: Address) {
  const { address: walletAddress, chainId } = useAccount();

  // страница квеста передает адрес автора, профиль использует подключенный кошелек
  const address = targetPlayer ?? walletAddress;

  // адрес контракта выбирается по сети, к которой подключен кошелек
  const guildRewardsAddress =
    chainId === hardhat.id || chainId === sepolia.id
      ? contractAddresses[chainId].guildRewards
      : undefined;

  return {
    address: guildRewardsAddress,
    abi: guildRewardsAbi,
    chainId,
    // один и тот же адрес игрока передается в getStats и previewRewards
    args: address ? ([address] as const) : undefined,
    // запрос запускается, когда известны адрес игрока и адрес контракта
    enabled: Boolean(address && guildRewardsAddress),
  };
}

export function useStats(targetPlayer?: Address, shouldRead = true) {
  const { enabled, ...options } = useGuildRewardsReadOptions(targetPlayer);

  // из getStats читаются текущий опыт, уровень и здоровье выбранного игрока
  return useReadContract({
    ...options,
    functionName: "getStats",
    query: {
      // вызывающий экран может отключить запрос до загрузки своих данных
      enabled: enabled && shouldRead,
      // результат контракта преобразуется в объект с именованными полями
      select: ([xp, level, hp]) => ({ xp, level, hp }),
    },
  });
}

export function usePreviewRewards(targetPlayer?: Address, shouldRead = true) {
  const { enabled, ...options } = useGuildRewardsReadOptions(targetPlayer);

  // контракт рассчитывает награду и штраф по текущим характеристикам игрока
  return useReadContract({
    ...options,
    functionName: "previewRewards",
    query: {
      enabled: enabled && shouldRead,
      // штраф приходит положительным числом, знак минуса добавляется при выводе
      select: ([rewardXP, penaltyXP]) => ({ rewardXP, penaltyXP }),
    },
  });
}

export function useQuestRewardPreview(player?: Address) {
  const { address, abi, chainId, enabled } = useGuildRewardsReadOptions(player);

  // до загрузки автора прогноз не запрашивается даже при подключенном кошельке
  const canRead = Boolean(player && enabled);

  // характеристики и прогноз XP читаются для одного и того же автора квеста
  const statsQuery = useStats(player, canRead);
  const previewQuery = usePreviewRewards(player, canRead);

  // правила изменения HP читаются из контракта и сохраняются в кеше
  const options = {
    address,
    abi,
    chainId,
    query: { enabled: canRead, staleTime: Infinity },
  };

  // MAX_HP задает предел здоровья, остальные константы задают восстановление и потерю
  const maxHpQuery = useReadContract({ ...options, functionName: "MAX_HP" });
  const rewardHpQuery = useReadContract({
    ...options,
    functionName: "HP_REWARD",
  });
  const penaltyHpQuery = useReadContract({
    ...options,
    functionName: "HP_PENALTY",
  });

  // для расчета нужны текущее HP, прогноз XP и все три константы
  const hp = statsQuery.data?.hp;
  const xp = previewQuery.data;
  const maxHp = maxHpQuery.data;
  const rewardHp = rewardHpQuery.data;
  const penaltyHp = penaltyHpQuery.data;

  const queries = [
    statsQuery,
    previewQuery,
    maxHpQuery,
    rewardHpQuery,
    penaltyHpQuery,
  ];

  // панель получает общий статус загрузки и ошибки по всем запросам
  const status = {
    isLoading: queries.some((query) => query.isLoading),
    isError: queries.some((query) => query.isError),
  };

  // прогноз выводится после получения всех данных
  // проверка на undefined позволяет использовать нулевые значения HP и штрафов
  if (
    !canRead ||
    !xp ||
    hp === undefined ||
    maxHp === undefined ||
    rewardHp === undefined ||
    penaltyHp === undefined
  ) {
    return { ...status, data: undefined };
  }

  // недостающее здоровье показывает, сколько HP еще можно восстановить
  const missingHp = maxHp - hp;

  return {
    ...status,
    data: {
      ...xp,
      // лечение ограничивается недостающим HP, потеря - оставшимся HP
      rewardHP: rewardHp < missingHp ? rewardHp : missingHp,
      penaltyHP: penaltyHp < hp ? penaltyHp : hp,
    },
  };
}

export function useProgressLimits() {
  // в профиле пределы читаются для сети подключенного кошелька
  const { address, abi, chainId, enabled } = useGuildRewardsReadOptions();

  // постоянные значения контракта сохраняются в кеше
  const options = {
    address,
    abi,
    chainId,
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

  // отслеживаются события изменения характеристик только этого игрока
  // при новом событии профиль может заново загрузить данные и прогноз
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
