import { useQuery } from "@tanstack/react-query";
import { useAccount } from "wagmi";

// тестовые характеристики игрока
const demoStats = {
  xp: 240n,
  level: 3n,
  hp: 80n,
};

export function useStats() {
  const { address, chainId } = useAccount();

  return useQuery({
    // статистика относится к кошельку в выбранной сети
    queryKey: ["stats", chainId, address],
    enabled: Boolean(address),
    queryFn: () => demoStats,
  });
}
