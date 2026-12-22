# AGENTS.md — CinnyT

> Документ для AI-агентов и разработчиков, работающих с форком CinnyT (бывш. Cinny Telegram Edition).
> Содержит архитектуру, правила разработки, миграции, сборки и специфику кастомных модификаций.

---

## 1. Обзор проекта

Это **форк** клиента [Cinny](https://github.com/cinnyapp/cinny) (Matrix-клиент на React) под именем **CinnyT**.
В форк внесены UI/UX модификации под паттерны Telegram. Автор форка: Sergey Pikalov (Telegram @sfpikalov).

> ⚠️ **Владелец использует не только веб-версию, но и десктопное приложение `cinny-desktop`.**
> Любое изменение веб-клиента считается незавершённым, пока оно не проверено в десктопе.
> После пуша в `cinny/dev` обязательно обнови submodule в `cinny-desktop`, пересобери приложение и проверь артефакты — см. §5.4.

- **Текущая версия форка:** `5.0.3` (релизный тег: `v5.0.3-tg.1`)
- **Базовый апстрим:** Cinny `v5.0.3`
- **Ключевое архитектурное отличие v5:** Cinny v5 полностью отказался от `matrix-js-sdk` в пользу собственного SDK **Neurone** (`neurone` 0.0.12) и слоя `ClientContext` (`src/client/`). Импорт `matrix-js-sdk` в коде `src/app` и `src/client` **строго запрещён**.

Полный список изменений документирован в:
- `CINNY_TG_MOD_CHANGELOG.md`
- `docs/superpowers/specs/2026-12-09-cinny-v5-migration-design.md`
- `docs/superpowers/plans/2026-12-09-cinny-v5-migration.md`

---

## 2. Структура репозиториев

Проект состоит из **двух связанных репозиториев**:

| Репозиторий | Тип | Назначение | Ветка | Origin | Upstream |
|---|---|---|---|---|---|
| `cinny` | Веб-приложение (React + Vite) | UI/UX, логика чатов, треды | `dev` | `Novusbot/cinny` | `cinnyapp/cinny` |
| `cinny-desktop` | Tauri 2.x обертка (Rust) | Десктопное приложение | `dev` | `Novusbot/cinny-desktop` | `cinnyapp/cinny-desktop` |

### Связь между репозиториями

`cinny-desktop/cinny` — это **git submodule**, указывающий на наш форк веба:

| Поле | Значение |
|---|---|
| Путь | `cinny-desktop/cinny` |
| URL | `https://github.com/Novusbot/cinny.git` |
| Ветка | `dev` |
| Состояние | запинен на тег форка (например `v5.0.3-tg.1`) |

Обновить submodule до свежего состояния:
```bash
cd /Users/spikalov/Проекты/Matrix/cinny-desktop
git submodule sync
git submodule update --init --recursive
```

---

## 3. Архитектура v5 (Neurone SDK) для разработчиков и AI-агентов

В Cinny v5 нет глобального объекта `matrix-js-sdk`, нет классов `Room` и `MatrixEvent`. Вместо них:

### 3.1 Доступ к данным клиента
- Хук `const ct = useClient();` возвращает `ClientContext` (`src/client/context.ts`).
- Свойства `ct`:
  - `ct.session`: `{ userId, baseUrl, deviceId, accessToken }`
  - `ct.rooms.join`: множество или мапа идентификаторов присоединенных комнат
  - `ct.roomToTimeline`: мапа активных таймлайнов `Timeline`
  - `ct.roomToLatestEvent`: `ObservableValue<Map<string, MessageEventWithoutRoomId>>`
  - `ct.directRooms`: `ObservableValue<Set<string>>`
  - `ct.decryption`: менеджер дешифрования `DecryptionManager`
  - `ct.memberCache`: кеш участников `MemberCache` (`ct.memberCache.getMember(roomId, userId)`)
  - `ct.storage.joinRoomMember`: хранилище участников IndexedDB (`getJoinRoomMemberId(roomId, userId)`)
  - `ct.requestAuthJSON(url, options)`: выполнение авторизованных HTTP-запросов к Matrix CS API

### 3.2 События и отправка сообщений
- События типизированы как `MessageEventWithoutRoomId` (`neurone/lib/api/types`). Поля: `event_id`, `type`, `sender`, `content`, `origin_server_ts`, `unsigned`.
- Отправка сообщений происходит через локальный таймлайн:
  ```ts
  const timeline = ct.roomToTimeline.read.get(roomId);
  const localMessage = new LocalMessage(roomId, MessageEvent.RoomMessage, content);
  timeline.sendMessage(localMessage, wireMessage, ct.getTxnId());
  ```
- Для зашифрованных комнат сообщение предварительно шифруется:
  ```ts
  await ct.machine.roomEncryption.prepareEncryptionSession(roomId);
  const encStr = await ct.machine.roomEncryption.encryptMessageEvent(roomId, MessageEvent.RoomMessage, content);
  const wireMessage = new LocalMessage(roomId, MessageEvent.RoomMessageEncrypted, JSON.parse(encStr));
  ```

### 3.3 Расшифровка событий (e2ee)
- Вне комнаты (например, для превью чатов) вызов `getDecryptedMessageEvent` возвращает данные только для уже расшифрованных событий.
- Чтобы расшифровать последнее сообщение для превью без входа в комнату:
  ```ts
  const encEvent = ct.decryption.decryptableMessageEvent(roomId, event);
  if (encEvent.decryption.read instanceof EventDecryptionIdle) {
    encEvent.decrypt();
  }
  encEvent.decryption.subscribe((status) => {
    if (status instanceof EventDecryptionSuccess) {
      // обновить превью расшифрованным текстом
    }
  });
  ```

### 3.4 Треды
- Upstream v5 имеет **нативную поддержку тредов**: `ThreadTimeline`, `ThreadView`, `ThreadSelector`. Кастомная реализация тредов из v4 удалена — используется нативный механизм v5.

---

## 4. Кастомные модификации форка CinnyT

Ключевые фичи форка, сохранённые и перенесённые на v5:

### 4.1 Навигация и UX
- **Нативная навигация macOS** (`src/app/hooks/useMacNavigation.ts`):
  - Горизонтальный свайп двумя пальцами / Magic Mouse вызывает возврат назад.
  - Если открыта модалка — диспатчит `Escape`, закрывая модалку.
- **Умная иерархическая навигация** (`src/app/state/navigationStack.ts`, `src/app/hooks/useDialogStack.ts`):
  - Декларативный стек модалок через Jotai атомы `activeDialogsCountAtom` и `hasOpenDialogsAtom`.
  - Модалки регистрируются при маунте `useDialogStack().mount()` и снимаются `unmount()`.
- **Иерархический ESC в `Room.tsx`:**
  1. *Приоритет 1 (Модалки):* `hasOpenDialogs` $\rightarrow$ не перехватывать (модалка закроется сама).
  2. *Приоритет 2 (Выбор сообщений):* `selection.isActive` $\rightarrow$ сбросить выбор (`selection.clear()`).
  3. *Приоритет 3 (Треды):* `activeThread` $\rightarrow$ закрыть тред (`timeline.closeThread()`).
  4. *Приоритет 4 (Комната):* переход домой (`navigate(getHomePath())`).

### 4.2 UI Telegram-стиля
- **Единая лента чатов** (`src/app/pages/client/home/useHomeRooms.ts`):
  - Показывает все группы пользователя (включая привязанные к пространствам/Spaces) через `useRooms(ct, allRoomsAtom, mDirects)`.
- **DM + Rooms вместе на Home** (`src/app/pages/client/home/Home.tsx`):
  - Секция «Личные» (`home|dm`) расположена над «Комнатами» (`home|room`).
  - Обе секции сворачиваются независимо через `closedCategories`.
- **Telegram-стиль превью** (`src/app/features/room-nav/RoomNavItem.tsx`, `src/app/hooks/useRoomLastMessage.ts`):
  - Двухстрочный заголовок: название сверху, превью снизу (`-webkit-line-clamp: 2`).
  - Префикс «Вы: » для своих сообщений; аватарка и имя для чужих сообщений в группах.
  - Плейсхолдеры для медиа («📷 Фото», «🎥 Видео», «📎 Файл» и т.д.).
- **Визуальные разделители чатов** (`src/app/features/room-nav/styles.css.ts`):
  - Класс `.RoomTile` с псевдоэлементом `&::after` (отступ слева 56px, высота 1px, полупрозрачная линия).
- **Форматирование времени** (`src/app/utils/formatTime.ts`):
  - Функция `formatLastMessageTime`: Сегодня $\rightarrow$ `HH:mm`, Вчера $\rightarrow$ `Вчера`, до 7 дней $\rightarrow$ `Пн`/`Вт`, старше $\rightarrow$ `DD.MM.YY`.
- **Закрепление чатов (Pin/Unpin)** (`src/app/state/pinnedRooms.ts`):
  - Закрепление чатов вверху списка с иконкой булавки `Icons.Pin`. Хранение в localStorage по пользователю.

### 4.3 Функциональность сообщений
- **Режим выбора сообщений** (`src/app/state/messageSelection.ts`, `MessageSelectionBar.tsx`, `Message.tsx`):
  - Пункт меню «Выбрать» у любого неудалённого сообщения (`isSelectable = !edit && !redacted`).
  - Чекбоксы выбора, нижняя панель `MessageSelectionBar` с пакетным удалением и пересылкой.
- **Диалог пересылки (Forward Dialog)** (`src/app/features/forward-dialog/*`):
  - Нативный диалог на Neurone SDK: поиск комнат и личек, комментарий до 5 строк, превью пересылаемого, безопасный заголовок `buildForwardHeader`.
  - Без поискового запроса список сортируется по активности — по дате последнего сообщения, новые сверху (тот же компаратор, что в списке чатов: `factoryRoomIdByActivityThenName(activityTsScope(ct, roomToLatestEvent), getRoomName)` из `src/app/utils/sort.ts`; при равном timestamp — по алфавиту). Настройка `roomListByActivity` в диалоге не читается. С запросом — порядок релевантности поиска.
- **Вставка гиперссылок по Cmd+K / Ctrl+K** (`src/app/features/insert-link-dialog/*`, `RoomInput.tsx`):
  - Извлечение выделенного текста в Slate, авто-вставка URL из буфера обмена, форматирование `[text](url)`.
  - В десктопе буфер читается через `@tauri-apps/plugin-clipboard-manager` (при наличии `__TAURI_INTERNALS__`), в вебе — через `navigator.clipboard.readText()`. Не заменять нативный вызов на Web API: в WKWebView на macOS он показывает системное меню «Paste» и требует лишний клик перед открытием диалога.
- **Поиск людей по `@`** (`src/app/hooks/useUserDirectorySearch.ts`, `Search.tsx`):
  - Запрос к Matrix User Directory homeserver'а при префиксе `@`, быстрый переход к созданию лички.
- **Контекстный Cmd+F** (`src/app/features/search/Search.tsx`):
  - В комнате открывает поиск по сообщениям комнаты; вне комнаты — модальный быстрый поиск.
- **Балансированные скобки в Markdown** (`src/app/plugins/markdown/inline/rules.ts`):
  - Регулярное выражение `LINK_URL` поддерживает вложенные круглые скобки (например, ссылки на статьи Wikipedia).

### 4.4 Брендинг
- Имя приложения: **CinnyT**.
- Логотип: птичка CinnyT (`public/res/png/cinnyt-logo.png`, `public/favicon.ico`).
- Страница настройки / About: подпись автора *Sergey Pikalov (@sfpikalov)*, перечень фич и кнопка «Открыть веб-версию».

---

## 5. Сборка, запуск и контроль качества

### 5.1 Автоматический контроль качества (Gate)
Перед любым коммитом **обязательно** запускать:
```bash
./scripts/check-fork.sh
```
Скрипт проверяет 4 барьера:
1. Отсутствие запрещённых импортов `matrix-js-sdk` в `src/app` и `src/client`.
2. Отсутствие маркеров конфликтов git (`<<<<<<<`, `>>>>>>>`).
3. Компиляцию TypeScript: `npx tsc --noEmit` (должно быть ровно 0 ошибок).
4. Production-сборку приложения: `npm run build`.

### 5.2 Запуск веб-клиента
```bash
cd /Users/spikalov/Проекты/Matrix/cinny
npm start        # dev-сервер http://localhost:8080
npm run build    # production сборка в dist/
```

### 5.3 Десктоп (cinny-desktop)
```bash
cd /Users/spikalov/Проекты/Matrix/cinny-desktop
npm run tauri dev       # dev-режим (веб + Tauri)
npm run tauri build     # локальная production-сборка под macOS (.app + .dmg)
```
Артефакты production-сборки:
- `src-tauri/target/release/bundle/macos/CinnyT.app`
- `src-tauri/target/release/bundle/dmg/CinnyT_<version>_aarch64.dmg`

`npm run tauri` перед запуском копирует `cinny-desktop/config.json` в `cinny/config.json`, поэтому submodule может выглядеть «грязным» — это ожидаемо, коммитить `cinny/config.json` в веб-репозиторий не нужно.

### 5.4 Обязательная проверка десктопа после изменений веба
Десктоп собирается из **submodule** `cinny-desktop/cinny`, припиненного к конкретному коммиту/тегу. Изменения, запушенные в `/Users/spikalov/Проекты/Matrix/cinny`, сами в десктоп **не попадают**.

После каждого пуша в `cinny/dev`, который должен быть доступен в десктопе:
```bash
cd /Users/spikalov/Проекты/Matrix/cinny-desktop
git -C cinny fetch origin dev
git -C cinny checkout <commit-или-тег>
npm run tauri build
```
Проверь, что собрались оба артефакта из §5.3. Для быстрой проверки без установщика можно собрать только `.app`:
```bash
npm run tauri build -- --bundles app
```

**Если `bundle_dmg.sh` упал:**
- `.app` к этому моменту уже собран, на работу приложения ошибка не влияет — можно запускать `.app` напрямую.
- Почти всегда причина — зависший временный образ от предыдущей попытки. Проверь и отмонтируй:
  ```bash
  hdiutil info | grep -Ei 'Cinny|dmg\.'
  diskutil eject /Volumes/dmg.XXXXXX
  rm -f src-tauri/target/release/bundle/macos/rw.*.dmg
  ```
- После очистки повтори `npm run tauri build`. Предупреждение `STATIC_VCRUNTIME is deprecated` относится к Windows и на macOS-сборку не влияет.

---

## 6. Синхронизация версий и релизы

Версия синхронизируется в следующих местах:
1. `cinny/package.json` $\rightarrow$ `"version": "5.0.3"`
2. `cinny-desktop/package.json` и `cinny-desktop/package-lock.json` $\rightarrow$ `"version": "5.0.3"`
3. `cinny-desktop/src-tauri/Cargo.toml` $\rightarrow$ `version = "5.0.3"`
4. `cinny-desktop/src-tauri/Cargo.lock` (обновляется через `cargo update --workspace`)
5. `cinny-desktop/src-tauri/tauri.conf.json` $\rightarrow$ `"version": "5.0.3"`

Канонический способ обновить версию десктопа (обновляет npm-версии, `Cargo.toml`, `Cargo.lock`, `tauri.conf.json` и переключает submodule на последний тег):
```bash
cd /Users/spikalov/Проекты/Matrix/cinny-desktop
npm run bump 5.0.3
```

Теги форка веба используют суффикс `-tg.N`:
- `v5.0.3-tg.1`

### Порядок публикации обновления:
1. В репозитории `cinny` зафиксировать изменения на ветке `dev`.
2. Запушить `dev` и тег в origin:
   ```bash
   git push origin dev
   git push origin v5.0.3-tg.1
   ```
3. В репозитории `cinny-desktop` обновить submodule:
   ```bash
   cd /Users/spikalov/Проекты/Matrix/cinny-desktop
   git -C cinny fetch origin --tags
   git -C cinny checkout v5.0.3-tg.1
   git add cinny
   git commit -m "chore: запинить submodule cinny на v5.0.3-tg.1"
   git push origin dev
   ```
4. Собрать локально macOS-десктоп: `npm run tauri build` и убедиться, что собрались и `.app`, и `.dmg` (§5.3–5.4).
5. Для сборки Windows-установщика коллег: GitHub Actions $\rightarrow$ **Windows build** $\rightarrow$ **Run workflow** вручную.

### Definition of Done для изменений веб-клиента:
- [ ] `./scripts/check-fork.sh` проходит полностью.
- [ ] Изменение проверено в веб-версии (`npm start`).
- [ ] Изменение запушено в `cinny/dev`.
- [ ] Submodule в `cinny-desktop` обновлён на этот коммит/тег.
- [ ] `npm run tauri build` успешен, `.app` и `.dmg` собраны.
- [ ] Изменение проверено в запущенном десктопном приложении, а не только в браузере.
