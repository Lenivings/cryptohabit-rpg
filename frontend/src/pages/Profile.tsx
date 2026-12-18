import { useAccount } from "wagmi";
import {
  usePreviewRewards,
  useProgressLimits,
  useStats,
  useWatchPlayerStats,
} from "../hooks/useStats";
import "../styles/profile.css";

export default function Profile() {
  const { address } = useAccount();
  const statsQuery = useStats();
  const previewQuery = usePreviewRewards();
  const limits = useProgressLimits();

  // после изменения характеристик заново загружаются данные и прогноз
  useWatchPlayerStats(() => {
    void statsQuery.refetch();
    void previewQuery.refetch();
  });

  const { data: stats } = statsQuery;
  const { data: preview } = previewQuery;
  const { xpPerLevel, maxHp } = limits;

  // шкалы доступны после загрузки характеристик и пределов
  const canShowStats =
    stats !== undefined &&
    xpPerLevel !== undefined &&
    xpPerLevel > 0n &&
    maxHp !== undefined &&
    maxHp > 0n;
  const isStatsLoading = statsQuery.isLoading || limits.isLoading;
  const isStatsError = statsQuery.isError || limits.isError;

  // полоса показывает только опыт внутри текущего уровня
  const levelXp = canShowStats ? stats.xp % xpPerLevel : 0n;
  // подсказка подсвечивается, если осталось меньше 30 процентов HP
  const isLowHp = canShowStats && stats.hp * 100n < maxHp * 30n;
  const shortAddress = address
    ? `${address.slice(0, 4)}…${address.slice(-4)}`
    : undefined;

  return (
    <section className="profile">
      <h1 className="profile__title">Профиль</h1>

      <section className="profile-progress" aria-label="Опыт и здоровье">
        {!canShowStats && (
          <p className="profile-progress__hint" role="status">
            {isStatsError
              ? "Не удалось загрузить характеристики."
              : isStatsLoading
                ? "Загружаем характеристики..."
                : "Характеристики доступны в сети Hardhat."}
          </p>
        )}

        {canShowStats && (
          <>
            <header className="profile-progress__identity">
              <strong className="profile-progress__level">
                Ур. {stats.level.toString()}
              </strong>
              {shortAddress && (
                <span className="profile-progress__address" title={address}>
                  {shortAddress}
                </span>
              )}
            </header>

            <div className="profile-progress__row" data-stat="xp">
              <div className="profile-progress__labels">
                <span id="profile-xp-label">XP</span>
                <span className="profile-progress__value">
                  {levelXp.toString()} / {xpPerLevel.toString()} до ур.{" "}
                  {(stats.level + 1n).toString()}
                </span>
              </div>

              <progress
                className="profile-progress__bar"
                aria-labelledby="profile-xp-label"
                value={Number(levelXp)}
                max={Number(xpPerLevel)}
              />

              {preview && (
                <p className="profile-progress__hint">
                  Сейчас за успех{" "}
                  <strong data-tone="success">
                    +{preview.rewardXP.toString()} XP
                  </strong>
                  {", за провал "}
                  <strong data-tone="danger">
                    {preview.penaltyXP > 0n ? "−" : ""}
                    {preview.penaltyXP.toString()} XP
                  </strong>
                </p>
              )}
              {!preview && previewQuery.isLoading && (
                <p className="profile-progress__hint">Загружаем прогноз...</p>
              )}
              {!preview && previewQuery.isError && (
                <p className="profile-progress__hint">
                  Не удалось загрузить прогноз.
                </p>
              )}
            </div>

            <div className="profile-progress__row" data-stat="hp">
              <div className="profile-progress__labels">
                <span id="profile-hp-label">HP</span>
                <span className="profile-progress__value">
                  {stats.hp.toString()} / {maxHp.toString()}
                </span>
              </div>

              <progress
                className="profile-progress__bar"
                aria-labelledby="profile-hp-label"
                aria-describedby="profile-hp-hint"
                value={Number(stats.hp)}
                max={Number(maxHp)}
              />

              <p id="profile-hp-hint" className="profile-progress__hint">
                <span data-tone={isLowHp ? "danger" : undefined}>
                  Мало здоровья — меньше опыта.
                </span>{" "}
                {isLowHp
                  ? "Выполни квест, чтобы восстановить HP."
                  : "За успех восстанавливается до 10 HP, за провал теряется до 20 HP."}
              </p>
            </div>
          </>
        )}
      </section>
    </section>
  );
}
