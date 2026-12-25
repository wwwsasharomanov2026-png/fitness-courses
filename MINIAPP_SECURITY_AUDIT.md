# Аудит безопасности Telegram Mini App API

Дата: 25 декабря 2026  
Репозиторий: `wwwsasharomanov2026-png/fitness-courses`  
Проверенный commit: `2ce53d4b412ee675c3fa4f84776fe521fced9399`  
Supabase project ref: `kkxfgdjzwtfcnkzdbawt`

## Итог

По проверенным маршрутам API не обнаружено подтверждённого обхода привязки Telegram-аккаунта или доступа к чужим тренировочным данным. Сервер проверяет Telegram initData, получает внутренний `user_id` через таблицу привязок и выполняет запросы от service role с фильтрами владельца.

Есть два реальных технических риска для дальнейшей работы:
1. Telegram initData принимается в течение 24 часов после `auth_date`. Подпись защищает целостность данных, но сама по себе не предотвращает повторное использование перехваченного initData в течение этого окна.
2. Запись замеров пока работает по схеме read-modify-write всего JSONB `workout_progress.progress_data`. При параллельном сохранении сайта и Mini App возможна потеря одного из обновлений. Для исправления уже подготовлен отдельный SQL draft атомарных RPC, но он не применён.

## Что проверено

### 1. Авторизация и владение аккаунтом

- Production Edge Function `sasha-up-miniapp-api` активна, версия 6, `verify_jwt=false`.
- Отключённая стандартная JWT-проверка компенсируется собственной проверкой Telegram initData: сервер строит HMAC-SHA-256 по алгоритму Telegram Web Apps с секретом из `TELEGRAM_BOT_TOKEN`.
- Проверяются подпись, наличие Telegram user object, положительный безопасный числовой Telegram ID и `auth_date`: не старше 24 часов и не более чем на 60 секунд в будущем.
- Перед обработкой действия `requireAccount` ищет ровно одну запись в `sasha_up_telegram_accounts` по проверенному Telegram ID. Ноль или несколько записей приводят к отказу.
- Внутренний `user_id` берётся из найденной записи. Клиент не может выбрать чужой `user_id` для запросов API.
- Чтение и запись тренировок, профиля, замеров, уведомлений и заказов в Edge Function ограничиваются этим серверным `user_id`.
- Доступ к контенту программы выдаётся только при наличии оплаченного и неархивного заказа пользователя.

### 2. Защита тренировок и повторных запросов

- Перед сохранением подхода API проверяет, что сессия принадлежит связанному аккаунту и ещё не завершена.
- RPC `sasha_up_miniapp_save_set` блокирует строку сессии, использует уникальную пару `(user_id, client_set_id)` и возвращает ранее созданную запись при повторе того же запроса.
- Повторное использование того же client ID для другой сессии отклоняется.
- Уникальный индекс активной тренировки на пользователя защищает от создания двух активных сессий при гонке запросов.
- Размер тела запроса ограничен 32 КБ; API принимает POST и OPTIONS.

### 3. RLS, привилегии и SECURITY DEFINER

Read-only проверка production metadata показала:

- RLS включён на `workout_sessions`, `workout_logs` и `workout_progress`; политики обычных пользователей ограничивают строки через `auth.uid() = user_id`.
- Для UPDATE на `workout_sessions` и `workout_progress` присутствуют и `USING`, и `WITH CHECK`.
- `sasha_up_miniapp_set_events`, `sasha_up_notification_preferences`, `sasha_up_telegram_accounts` и `sasha_up_telegram_link_codes` имеют RLS без пользовательских политик; проверенные таблицы не дают SELECT-привилегий `anon` и `authenticated`, доступ есть у `service_role`.
- RPC сохранения подхода, статистики и истории — SECURITY DEFINER с ограниченным EXECUTE только для `service_role`. В SQL используются квалифицированные имена таблиц и зафиксированный search_path.
- `create_sasha_up_telegram_link_code` также SECURITY DEFINER и доступна роли authenticated. Внутри функции проверяется `auth.uid()`, код ограничен форматом 48 hex-символов, в таблицу записывается SHA-256 hash, срок действия — 10 минут, search_path пустой. Текущая рекомендация Supabase по этой функции выглядит как общий advisory для SECURITY DEFINER, а не как подтверждённый обход авторизации в проверенном теле функции.

### 4. CORS и секреты

- CORS сейчас разрешает любой Origin, но не включает `Access-Control-Allow-Credentials`; API требует заголовок Authorization с Telegram initData.
- Широкий Origin сам по себе не обходит HMAC-проверку. Тем не менее его можно сузить после проверки реальных origin Telegram Web Apps и всех способов запуска Mini App.
- Telegram bot token и Supabase service key читаются только из серверного окружения. В браузерном `miniapp/app.js` используется Telegram initData; service key не передаётся.
- Стандартная проверка Supabase JWT для этой функции намеренно отключена, поскольку клиент авторизуется через Telegram initData, а не Supabase access token. Нельзя включать `verify_jwt=true` без изменения клиентской схемы авторизации.

## Найденные риски и рекомендации

### Средний приоритет: окно повторного использования initData

Текущий срок — 24 часа. Если действительный initData попадёт к постороннему лицу, он может быть повторно использован до истечения срока. Это не означает, что перехват происходил.

Рекомендуемое направление: обменять проверенный initData на короткоживущую серверную сессию Mini App, а последующие запросы подписывать этим токеном. Срок Telegram initData можно будет сократить после проверки сценариев долгой тренировки и повторного открытия приложения. Простое сокращение до 5–15 минут без обновления сессии может прервать работу пользователя.

### Средний приоритет: атомарная запись замеров

Текущий API читает весь JSONB, добавляет замер и отправляет весь объект обратно. Сайт может в это время сохранить устаревший снимок. Draft `supabase/drafts/20261225_atomic_workout_progress_sync.sql` предлагает атомарные RPC и уже имеет контрактный тест, но перед внедрением нужно проверить SQL в disposable PostgreSQL и согласованно переключить сайт и Edge Function.

### Низкий приоритет: рекомендации Supabase Security Advisor

Read-only Security Advisor вернул:
- выключенную защиту паролей от известных утечек;
- предупреждение о доступной authenticated-функции `create_sasha_up_telegram_link_code`;
- десять таблиц с RLS без политик.

Для таблиц Mini App без политик проверено отсутствие SELECT-привилегий у anon/authenticated. Функция создания link code требует отдельного сохранения явного `auth.uid()` guard и контроля привилегий при будущих изменениях. Leaked Password Protection можно включить отдельно в настройках Auth после оценки влияния на регистрацию и смену пароля. Ничего из этого не менялось в рамках аудита.

## Расхождение между GitHub и production

- В GitHub на commit `2ce53d4` Edge Function source уже содержит подготовку облачной библиотеки: `optionalUserLibrary`, `save_user_library`, `library_available` и revision-checked RPC.
- Production Edge Function остаётся на версии 6. Полученный из Supabase production source не содержит этих cloud-library действий.
- Read-only запрос `to_regclass('public.sasha_up_user_library')` вернул `null`: production-таблица облачной библиотеки отсутствует.
- Поэтому планы и избранное Mini App пока не синхронизируются через облако; работает account-scoped localStorage fallback. Публикация GitHub Pages не разворачивает Edge Function в Supabase.

## CI и ограничения проверки

Для commit `2ce53d4` подтверждены успешные результаты:
- Site quality checks;
- SASHA UP Mini App quality;
- Deploy FORM to GitHub Pages (build и deploy).

Проверка основана на чтении кода, production metadata, Security Advisor и CI. Не выполнялись live fuzzing Telegram initData, тест с перехваченным токеном, реальный Telegram E2E, две одновременные записи в production или изменения production данных.

## Безопасный порядок дальнейшей работы

1. Подготовить и протестировать короткоживущую серверную сессию после Telegram HMAC validation; не менять действующий API до прохождения тестов.
2. Прогнать SQL draft атомарных замеров на отдельной локальной PostgreSQL и добавить тест реальных конкурентных транзакций.
3. Подготовить rollout облачной библиотеки: сначала согласованная SQL migration, затем Edge Function deployment, затем smoke test на отдельном тестовом аккаунте.
4. Перед любыми production migration или заменой Edge Function получить отдельное подтверждение пользователя.
