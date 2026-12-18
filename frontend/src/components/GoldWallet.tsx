import { useEffect, useState } from "react";
import { formatUnits } from "viem";
import {
  useAccount,
  useReadContract,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { hardhat, sepolia } from "wagmi/chains";
import { contractAddresses, goldTokenAbi } from "../config/contracts";

// перевод времени из миллисекунд в секунды
function getCurrentSecond() {
  return Math.floor(Date.now() / 1000);
}

// остаток времени в формате ЧЧ:ММ:СС
function formatCountdown(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;

  return [hours, minutes, remainingSeconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

export default function GoldWallet() {
  const { address, chainId } = useAccount();
  const [currentSecond, setCurrentSecond] = useState(getCurrentSecond);

  // срок следующей выдачи до отправки транзакции
  const [claimTimeBeforeSend, setClaimTimeBeforeSend] = useState<bigint>();

  // адрес GoldToken в выбранной сети
  const goldTokenAddress =
    chainId === hardhat.id || chainId === sepolia.id
      ? contractAddresses[chainId].goldToken
      : undefined;

  // запросы доступны при наличии адресов кошелька и токена
  const canReadGold = Boolean(address && goldTokenAddress);

  // баланс GOLD подключенного кошелька
  const { data: balance, refetch: refetchBalance } = useReadContract({
    address: goldTokenAddress,
    abi: goldTokenAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId,
    query: { enabled: canReadGold },
  });

  // контракт хранит срок следующей выдачи для каждого кошелька
  const {
    data: nextClaimTime,
    refetch: refetchClaimTime,
    isError: hasClaimTimeError,
  } = useReadContract({
    address: goldTokenAddress,
    abi: goldTokenAbi,
    functionName: "nextClaimTime",
    args: address ? [address] : undefined,
    chainId,
    query: { enabled: canReadGold },
  });

  // после подписи кошелек возвращает хеш транзакции
  const {
    writeContract,
    data: transactionHash,
    isPending: isWaitingForWallet,
    error: walletError,
  } = useWriteContract();

  // подтверждение транзакции в блоке отслеживается по хешу
  const {
    data: receipt,
    isLoading: isWaitingForBlock,
    error: transactionError,
  } = useWaitForTransactionReceipt({
    hash: transactionHash,
    chainId,
  });

  const isClaimConfirmed = receipt?.status === "success";
  const claimError = walletError ?? transactionError;
  const isCooldownError =
    claimError?.message.includes("Faucet: wait 24 hours") ?? false;

  // время до следующей выдачи в секундах
  const remainingSeconds = Math.max(
    0,
    Number(nextClaimTime ?? 0n) - currentSecond,
  );
  const hasCooldown = remainingSeconds > 0;

  // после выдачи кнопка заблокирована до получения нового срока
  const isUpdatingClaimTime =
    isClaimConfirmed && nextClaimTime === claimTimeBeforeSend;

  // отсчет обновляется раз в секунду до окончания ожидания
  useEffect(() => {
    if (!hasCooldown) return;

    const timer = window.setInterval(() => {
      setCurrentSecond(getCurrentSecond());
    }, 1000);

    return () => window.clearInterval(timer);
  }, [hasCooldown]);

  useEffect(() => {
    // баланс обновляется после подтверждения транзакции
    if (isClaimConfirmed) {
      void refetchBalance();
    }

    // срок запрашивается после выдачи или отказа из-за лимита
    if (isClaimConfirmed || isCooldownError) {
      void refetchClaimTime();
    }
  }, [isClaimConfirmed, isCooldownError, refetchBalance, refetchClaimTime]);

  // кнопка заблокирована во время проверки срока, ожидания или транзакции
  const isClaimDisabled =
    !canReadGold ||
    nextClaimTime === undefined ||
    hasClaimTimeError ||
    hasCooldown ||
    isWaitingForWallet ||
    isWaitingForBlock ||
    isUpdatingClaimTime;

  function handleClaim() {
    if (
      isClaimDisabled ||
      !address ||
      !goldTokenAddress ||
      chainId === undefined
    ) {
      return;
    }

    // текущее время и срок сохраняются перед отправкой
    setCurrentSecond(getCurrentSecond());
    setClaimTimeBeforeSend(nextClaimTime);

    // faucet начисляет 100 GOLD отправителю транзакции
    writeContract({
      address: goldTokenAddress,
      abi: goldTokenAbi,
      functionName: "faucet",
      account: address,
      chainId,
    });
  }

  // баланс 0 GOLD отображается после успешного чтения
  if (balance === undefined) return null;

  // подпись кнопки зависит от этапа транзакции и оставшегося времени
  let buttonLabel = "Получить золото";

  if (isWaitingForWallet) {
    buttonLabel = "Подтверди в кошельке";
  } else if (isWaitingForBlock) {
    buttonLabel = "Ждем блок";
  } else if (isUpdatingClaimTime) {
    buttonLabel = "Готово";
  } else if (hasCooldown) {
    buttonLabel = `Через ${formatCountdown(remainingSeconds)}`;
  }

  // баланс отображается с учетом 18 десятичных знаков GOLD
  return (
    <>
      <span className="app-header__gold-balance">
        {formatUnits(balance, 18)} GOLD
      </span>

      <button
        className="app-header__wallet-button"
        type="button"
        onClick={handleClaim}
        disabled={isClaimDisabled}
      >
        {buttonLabel}
      </button>

      {hasClaimTimeError && (
        <span role="alert">Не удалось проверить время следующей выдачи.</span>
      )}

      {claimError && !isCooldownError && (
        <span role="alert">Не удалось получить GOLD. Попробуй еще раз.</span>
      )}
    </>
  );
}
