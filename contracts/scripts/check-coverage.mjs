// Проверка порога покрытия контрактов тестами
//
// Зачем: у Hardhat 3 нет встроенной настройки «падать, если покрытие ниже N%».
// Поэтому после `npx hardhat test --coverage` мы сами читаем отчёт и решаем,
// зелёная сборка или красная
//
// Запуск (из папки contracts): node scripts/check-coverage.mjs 75
// Число в конце - порог в процентах. Если его не указать, берётся 75

import { readFileSync, appendFileSync } from "node:fs";

// 1. Порог берём из аргумента командной строки (то самое «75»)
const threshold = Number(process.argv[2] ?? 75);

// 2. Читаем отчёт покрытия, который создал `hardhat test --coverage`.
//    Формат lcov - обычный текст, где для каждого файла есть блок строк:
//      SF:   <- какой файл
//      LF:   <- сколько строк кода в файле можно проверить
//      LH:   <- сколько из них тесты реально выполнили
//      end_of_record    <- конец блока этого файла
const lcov = readFileSync("coverage/lcov.info", "utf8");

// 3. Разбираем отчёт
const files = [];
for (const record of lcov.split("end_of_record")) {
  const file = record.match(/^SF:(.+)$/m)?.[1]?.trim();

  // это не настоящие контракты, их покрытие нас не интересует.
  if (!file || file.includes("/mocks/")) continue;

  const found = Number(record.match(/^LF:(\d+)$/m)?.[1] ?? 0); // всего строк
  const hit = Number(record.match(/^LH:(\d+)$/m)?.[1] ?? 0); // покрыто строк
  files.push({ file, found, hit });
}

// 4. Если не нашли ни одного контракта, значит отчёт сломан или пуст.
//    Лучше упасть сразу, чем показать «0%» и запутать
if (files.length === 0) {
  console.error("В coverage/lcov.info нет ни одного контракта — проверь шаг покрытия.");
  process.exit(1);
}

// 5. Считаем общий процент: все покрытые строки / все строки, по всем контрактам
const found = files.reduce((s, f) => s + f.found, 0);
const hit = files.reduce((s, f) => s + f.hit, 0);
const percent = (hit / found) * 100;

// 6. Собираем таблицу «файл -> процент», чтобы было видно, какой контракт тянет вниз
const rows = files.map(
  (f) => `| ${f.file.replace(/^.*contracts\//, "contracts/")} | ${((f.hit / f.found) * 100).toFixed(2)}% |`,
);
const summary = [
  `### Покрытие контрактов: ${percent.toFixed(2)}% (порог ${threshold}%)`,
  "",
  "| Файл | Строки |",
  "| --- | --- |",
  ...rows,
].join("\n");

// Таблицу печатаем в лог шага...
console.log(summary);
// ...и, если скрипт запущен в GitHub Actions, ещё и на страницу запуска
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");

// 7. Главное: сравниваем с порогом
//    process.exit(1) = «ошибка» -> GitHub помечает проверку «Контракты» красной и не даёт смёржить PR
if (percent < threshold) {
  console.error(`\n✖ Покрытие ${percent.toFixed(2)}% ниже порога ${threshold}%`);
  process.exit(1);
}
console.log(`\n✔ Покрытие ${percent.toFixed(2)}% не ниже порога ${threshold}%`);
