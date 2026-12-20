import { useEffect, useId, useRef, useState } from "react";
import { formatUnits } from "viem";
import {
  useAccount,
  useReadContract,
  useTransactionReceipt,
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

  // значения короче двух цифр дополняются нулем
  return [hours, minutes, remainingSeconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

// дата и время следующей выдачи в часовом поясе браузера
function formatNextClaim(claimTime: bigint, currentSecond: number) {
  const claimDate = new Date(Number(claimTime) * 1000);
  const today = new Date(currentSecond * 1000);
  const tomorrow = new Date(today.getTime());
  tomorrow.setDate(tomorrow.getDate() + 1);

  let dayLabel = claimDate.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
  });

  if (claimDate.toDateString() === today.toDateString()) {
    dayLabel = "сегодня";
  } else if (claimDate.toDateString() === tomorrow.toDateString()) {
    dayLabel = "завтра";
  }

  const timeLabel = claimDate.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });

  return `${dayLabel}, ${timeLabel}`;
}

export default function GoldWallet() {
  const { address, chainId } = useAccount();

  // текущее время для отсчета до следующей выдачи
  const [currentSecond, setCurrentSecond] = useState(getCurrentSecond);

  // положение подсказки зависит от свободного места над кнопкой
  const claimTooltipId = useId();
  const claimTooltipRef = useRef<HTMLSpanElement>(null);
  const [isClaimTooltipBelow, setIsClaimTooltipBelow] = useState(true);

  function placeClaimTooltip(button: HTMLButtonElement) {
    const tooltip = claimTooltipRef.current;
    if (!tooltip) return;

    const spaceAbove = button.getBoundingClientRect().top;
    setIsClaimTooltipBelow(spaceAbove < tooltip.offsetHeight + 8);
  }

  // срок следующей выдачи до отправки транзакции
  const [claimTimeBeforeSend, setClaimTimeBeforeSend] = useState<bigint>();

  // адрес GoldToken определяется только для Hardhat и Sepolia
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

  // после отправки транзакции ее хеш используется для ожидания блока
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

  const claimError = walletError ?? transactionError;

  // отказ из-за суточного лимита приводит к проверке срока
  const isCooldownError =
    claimError?.message.includes("Faucet: wait 24 hours") ?? false;

  // при сбое ожидания проверяется результат уже отправленной транзакции
  const shouldCheckClaimReceipt = Boolean(
    transactionHash &&
    transactionError &&
    !receipt &&
    !walletError &&
    !isCooldownError,
  );

  const {
    data: checkedReceipt,
    isFetching: isCheckingClaimReceipt,
    refetch: refetchClaimReceipt,
  } = useTransactionReceipt({
    hash: transactionHash,
    chainId,
    query: { enabled: shouldCheckClaimReceipt, retry: false },
  });

  const claimReceipt = receipt ?? checkedReceipt;
  const isClaimConfirmed = claimReceipt?.status === "success";
  const hasClaimError =
    !isCooldownError &&
    !isClaimConfirmed &&
    (Boolean(claimError) || claimReceipt?.status === "reverted");

  // после окончания ожидания остаток времени равен нулю
  const remainingSeconds = Math.max(
    0,
    Number(nextClaimTime ?? 0n) - currentSecond,
  );
  const hasCooldown = remainingSeconds > 0;

  // после выдачи кнопка заблокирована, пока отображается прежний срок
  const isUpdatingClaimTime =
    isClaimConfirmed && nextClaimTime === claimTimeBeforeSend;

  // подтверждение показывается отдельно для каждой транзакции
  const [dismissedClaimHash, setDismissedClaimHash] =
    useState<typeof transactionHash>();

  const isShowingClaimSuccess =
    isClaimConfirmed &&
    (transactionHash !== dismissedClaimHash ||
      (isUpdatingClaimTime && !hasClaimTimeError));

  // после короткой паузы можно показать таймер следующей выдачи
  useEffect(() => {
    if (!isClaimConfirmed || !transactionHash) return;

    const timer = window.setTimeout(() => {
      setDismissedClaimHash(transactionHash);
    }, 2000);

    return () => window.clearTimeout(timer);
  }, [isClaimConfirmed, transactionHash]);

  // отсчет обновляется раз в секунду до окончания ожидания
  useEffect(() => {
    if (!hasCooldown) return;

    const timer = window.setInterval(() => {
      setCurrentSecond(getCurrentSecond());
    }, 1000);

    // интервал очищается после окончания отсчета или закрытия компонента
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
    isUpdatingClaimTime ||
    isShowingClaimSuccess ||
    isCheckingClaimReceipt;

  const isShowingClaimError = hasClaimError && !isClaimDisabled;

  function handleClaim() {
    // перед отправкой проверяются доступность выдачи, адреса и сеть
    if (
      isClaimDisabled ||
      !address ||
      !goldTokenAddress ||
      chainId === undefined
    ) {
      return;
    }

    // при неизвестном результате повторно проверяется прежняя транзакция
    if (shouldCheckClaimReceipt && !claimReceipt) {
      void refetchClaimReceipt();
      return;
    }

    // прежний срок сохраняется для сравнения после подтверждения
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

  // общий стиль для ожидания подписи и подтверждения в блоке
  const isClaimWaiting =
    isWaitingForWallet || isWaitingForBlock || isCheckingClaimReceipt;

  // таймер показывается после завершения выдачи
  const isShowingCooldown =
    hasCooldown && !isClaimWaiting && !isShowingClaimSuccess;

  // доля прошедшего времени за сутки
  const claimIntervalSeconds = 24 * 60 * 60;
  const cooldownProgress =
    1 - Math.min(remainingSeconds / claimIntervalSeconds, 1);

  // подпись кнопки зависит от этапа транзакции и оставшегося времени
  let buttonLabel = hasClaimTimeError ? "Срок недоступен" : "Забрать 100 GOLD";

  if (isShowingClaimSuccess) {
    buttonLabel = "Получено";
  } else if (isWaitingForWallet) {
    buttonLabel = "Жду подпись...";
  } else if (isClaimWaiting) {
    buttonLabel = "Получение...";
  } else if (isUpdatingClaimTime) {
    buttonLabel = "Готово";
  } else if (isShowingCooldown) {
    buttonLabel = "Через";
  } else if (isShowingClaimError) {
    buttonLabel = "Не вышло · ещё раз";
  }

  // баланс отображается с учетом 18 десятичных знаков GOLD
  // золотое оформление включается через data-ready при доступной выдаче
  return (
    <>
      <span className="app-header__gold-balance">
        {formatUnits(balance, 18)} GOLD
      </span>

      <span className="app-header__claim">
        <button
          className="app-header__wallet-button app-header__claim-button"
          data-ready={!isClaimDisabled && !isShowingClaimError}
          data-error={isShowingClaimError}
          data-waiting={isClaimWaiting && !isShowingClaimSuccess}
          data-success={isShowingClaimSuccess}
          data-cooldown={isShowingCooldown}
          type="button"
          onClick={handleClaim}
          onMouseEnter={(event) => placeClaimTooltip(event.currentTarget)}
          onFocus={(event) => placeClaimTooltip(event.currentTarget)}
          aria-describedby={isShowingCooldown ? claimTooltipId : undefined}
          aria-disabled={isShowingCooldown || undefined}
          disabled={isClaimDisabled && !isShowingCooldown}
        >
          {isClaimDisabled &&
          !isClaimWaiting &&
          !isShowingClaimSuccess &&
          !isShowingCooldown ? (
            buttonLabel
          ) : (
            <span className="app-header__claim-face">
              {buttonLabel}
              {isShowingClaimSuccess && (
                <span className="app-header__claim-amount">+100</span>
              )}
              {isShowingCooldown && (
                <>
                  <span className="app-header__claim-time">
                    {formatCountdown(remainingSeconds)}
                  </span>
                  <span
                    className="app-header__claim-progress"
                    style={{ transform: `scaleX(${cooldownProgress})` }}
                    aria-hidden="true"
                  />
                </>
              )}
            </span>
          )}
        </button>

        {isShowingCooldown && nextClaimTime !== undefined && (
          <span
            className="app-header__claim-tooltip"
            id={claimTooltipId}
            ref={claimTooltipRef}
            role="tooltip"
            data-below={isClaimTooltipBelow}
          >
            <span>Следующие 100 GOLD:</span>
            <span className="app-header__claim-tooltip-time">
              {formatNextClaim(nextClaimTime, currentSecond)}
            </span>
          </span>
        )}
      </span>

      {hasClaimTimeError && (
        <span className="app-header__claim-announcement" role="alert">
          Не удалось проверить время следующей выдачи.
        </span>
      )}

      {hasClaimError && (
        <span className="app-header__claim-announcement" role="alert">
          Не удалось получить GOLD. Попробуй еще раз.
        </span>
      )}
    </>
  );
}
