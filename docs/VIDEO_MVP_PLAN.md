# План реализации тестового MVP: полный цикл AI-монтажа на базе форка T3 Code

> Дата: 2026-12-27
> Репозиторий: `/Users/aleksandr/Work/Projects/t3code`
> Переиспользуемый рендер: `/Users/aleksandr/Work/Projects/BasaltCadence/packages/look-runtime` (Remotion 4.0 + `@remotion/player` + `@remotion/renderer` + `sucrase`/`acorn` sandbox)

---

## 1. Цель и критерии готовности (Definition of Done)

**Задача:** провести одно локальное сырое видео через полный цикл продакшена внутри форка `t3code` **без единого платного API-ключа** — используя уже установленные подписки агентов (`Claude Code`, `Codex`, `Antigravity`, `OpenCode`), локальный `ffmpeg`, локальную транскрибацию и перенесённый Remotion-рендер из `BasaltCadence`.

**Оценивается по (сквозной тестовый сценарий):**

1. Пользователь открывает папку видеопроекта, кладёт сырой ролик в `media/main/` и пишет в чате: _«Собери рилс 30–45 сек: убери паузы, добавь хук и субтитры»_.
2. Агент сам прогоняет ингест + локальную транскрибацию, собирает `v1` (JSON-таймлайн + TSX `look` на базе `@studio/design` и `@studio/kit`), делает Self-QC по 4 отрендеренным кадрам и открывает результат в правой панели **Video Stage**.
3. Пользователь смотрит живое превью 9:16 в `@remotion/player`, ставит 1–2 визуальные метки прямо на кадре (`P` точка / `R` область / `T` отрезок на filmstrip) или двигает точку на **2D Style Pad** → отправляет одним сообщением → получает **`v2`** (при этом `v1` сохраняется и доступен в 1 клик).
4. Кнопка **Export MP4** рендерит готовый файл `exports/v2.mp4` (`1080×1920`, H.264/AAC, нормализованный звук −14 LUFS, сжатые паузы, графика и субтитры из Remotion).

---

## 2. Архитектура: что берём готовым, что переносим, что пишем

```mermaid
flowchart LR
    U["Пользователь (Web / Electron)"] --> Chat["Chat + Tiptap Composer + 2D Style Pad"]
    U --> Stage["Right Panel: Video Stage (iframe @remotion/player + P/R/T Marks + Filmstrip)"]
    Stage -- "Marks (PNG + xywh + timeMs + word)" --> Chat
    Chat -- "RPC / Orchestration v2" --> Agent["Claude Code / Codex / Antigravity / OpenCode"]
    Agent -- "MCP video_* tools" --> Server["apps/server/src/video/"]
    Server --> Media["FFmpeg / ffprobe + Audio −14 LUFS + Proxy + Filmstrip"]
    Server --> STT["Локальный STT (transcribe-cpp / whisper)"]
    Server --> Runtime["packages/video-runtime (перенос BasaltCadence/look-runtime)"]
    Runtime --> Preview["Sandboxed iframe preview (postMessage)"]
    Runtime --> Export["@remotion/renderer sidecar → exports/vN.mp4 + 4 QC PNG"]
```

### Матрица переиспользования

| Слой                                               | Источник                   | Что именно используем                                                                                                                                                                          |
| -------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Агенты, треды, ворктри, чекпоинты**              | Уже в `t3code`             | `apps/server/src/orchestration-v2/`, `packages/provider-*`, `checkpointing/`                                                                                                                   |
| **MCP-инфраструктура**                             | Уже в `t3code`             | `apps/server/src/mcp/toolkits/` + `McpHttpServer.ts`                                                                                                                                           |
| **Локальный STT (Whisper)**                        | Уже в `t3code`             | `transcribe-cpp@0.6.0` + `apps/server/src/speech.ts` (0 внешних ключей)                                                                                                                        |
| **Вложения и HTTP-стриминг**                       | Уже в `t3code`             | `apps/server/src/attachmentStore.ts` + `apps/server/src/http.ts`                                                                                                                               |
| **Правая панель и композер**                       | Уже в `t3code`             | `apps/web/src/rightPanelStore.ts`, `RightPanelTabs.tsx`, `ComposerPromptEditorTiptap.tsx`                                                                                                      |
| **Remotion-движок кадра и дизайн-системы как код** | Перенос из `BasaltCadence` | `packages/look-runtime` → `packages/video-runtime` (`loader.ts`, `LookFrame.tsx`, `kit/`, `designs/*.tsx`, `looks/default.tsx`, `preview/main.tsx`, `scripts/render.mjs`, `scripts/check.mjs`) |
| **Новое для MVP**                                  | Пишем в форке              | `packages/contracts/src/video.ts`, `apps/server/src/video/`, `apps/server/src/mcp/toolkits/video/`, `apps/web/src/components/video/`                                                           |

---

## 3. Структура видеопроекта и контракты данных

### Модель проекта (обновлено 2026-12-27)

- **Проект** — папка с общей медиатекой. Отдельного «режима видеопроекта» и кнопки настройки нет: видеоинструменты есть у каждого чата.
- **Видео** — чат. У каждого свои версии `v1, v2…`, метки и экспорт; съёмка у чатов одного проекта общая.
- **Медиа** готовится сама (прокси, лента кадров, звук, транскрипт), откуда бы файл ни пришёл: «Медиа» в сайдбаре, вложение в чат, Finder.
- **Без проекта** — у чата своя папка, она появляется с первым сообщением; клипы до этого цепляются к сообщению.
- Git worktree съёмку не содержит, поэтому медиа всегда берётся из папки проекта.

### Файловая структура рабочей папки проекта

```text
<projectRoot>/
  media/{main,b-roll,copy-this,extras}/   # в интерфейсе: Съёмка, Перебивки, Референсы, Логотипы и звук
  .studio/
    cache/<sha256>/                       # probe, прокси, звук, лента кадров, транскрипт
    code/<sha256>.tsx                     # looks и дизайн-системы
    trash/                                # убранные из проекта файлы
    videos/<id чата>/
      marks/
      versions/vN/                        # spec, timeline, meta, marks, qc/, export.txt
  exports/<название чата> vN.mp4
```

### Ключевые типы (`packages/contracts/src/video.ts`)

1. **`CompositionTimeline`** — данные монтажа (совместимые с `packages/video-runtime/src/kit/`):
   - `fps` (30), `width` (1080), `height` (1920)
   - `segments[]`: `{ id, mediaKey, sourceStartMs, sourceEndMs, cropCenterXPermille, trimPauseMs? }`
   - `cutaways[]`: B-roll врезки с привязкой к выходному времени
   - `slots[]`: `{ id, kind: "title" | "stat_card" | "callout", timeMs, durationMs, props }` (минимум `durationMs >= 2000` для читаемости)
   - `words[]`: пересчитанные в выходную шкалу времени слова из транскрипта
2. **`VideoMark` («Point at it»):**
   - `id`, `version`, `kind: "point" | "box" | "range"`
   - `timeMs`, `endTimeMs?` (для `range`)
   - `box?: { x, y, w, h }` (нормализованные 0..1 относительно кадра 9:16)
   - `note: string`, `spokenWord?: string`, `snapshotAttachmentId: string` (PNG кадра с нарисованным пином/рамкой)
3. **`StyleCoords` («Drag the dot»):**
   - `pace: number` (`0..1`, ось `calmer ↔ faster`)
   - `effects: number` (`0..1`, ось `less ↔ more effects`)
   - `presetLabel`: вычисляемый ярлык (`Cinematic`, `Hype`, `Podcast`, `Jump-cut vlog`, `Balanced`, `Polished`)

---

## 4. Адаптация `BasaltCadence/packages/look-runtime` → `packages/video-runtime`

При переносе сохраняем принцип **«Монтаж — данные (`timeline.json`), вид — код (`look.tsx` + `design.tsx`)»**, и сразу закрываем 3 известных узких места из `BasaltCadence/docs/REMOTION.md`:

1. **Замена зависимостей на контракты `t3code`:**
   - Убираем `@cadence/bindings`, подключаем типы из `@t3tools/contracts/video`.
   - Алиасы виртуальных модулей в `loader.ts`: `@studio/kit` и `@studio/design` (с сохранением строгой AST-проверки `compileLook` и `checkDesign` через `sucrase` + `acorn`: запрет `fetch`, `window`, `globalThis`, `eval`, `Math.random`, `Date`; обязательный `import ... from "@studio/design"`).
2. **Превью в `apps/web` через изолированный iframe:**
   - Сервер отдаёт собранный `packages/video-runtime/dist/preview.html` + `preview.js` по отдельному origin/маршруту с жёстким CSP (`default-src 'none'`, медиа только с локального Range-эндпоинта).
   - Связь `VideoStagePanel ↔ iframe` по уже готовому протоколу `postMessage` (`look` / `seek` / `play` / `pause` / `sound` ↔ `ready` / `frame` / `ended` / `error`), плюс добавим команду `captureFrame` для снятия PNG-кадра под `VideoMark`.
3. **Устранение проблем экспорта на длинных 4K-файлах + звук уровня VBASE:**
   - Перед передачей в `render.mjs` нарезаем из длинного исходника только используемые сегменты (+1 с запас) или отдаём мастер-сегменты с уже прогнанной FFmpeg-цепочкой (`highpass=f=80`, лёгкий `afftdn`, `acompressor`, `loudnorm=I=-14:TP=-1.5:LRA=11`, сжатие пауз >350 мс до 120–160 мс, 20 мс audio crossfade на склейках).
   - В `scripts/render.mjs` добавляем режим `--qc-only` (быстрый рендер 4 контрольных PNG-кадров через `renderStill` без полного кодирования MP4 — экономит время на итерациях Self-QC).

---

## 5. MCP Toolkit `video_*` и системный скилл режиссёра

Регистрируем новый toolkit `apps/server/src/mcp/toolkits/video/` в `McpHttpServer.ts`, чтобы им одинаково пользовались Claude Code, Codex, Antigravity и OpenCode:

| Инструмент                                   | Что делает                                                                                                                                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `video_list_media`                           | Сканирует `media/{main,b-roll,copy-this,extras}` и возвращает статус ингеста + метаданные                                                                                                        |
| `video_ingest`                               | Запускает `ffprobe`, SHA-256 кэш, прокси 720p, filmstrip, аудио-мастеринг и локальную транскрибацию (`transcribe-cpp`)                                                                           |
| `video_get_transcript`                       | Возвращает транскрипт с word-level таймкодами и списком пауз > 350 мс                                                                                                                            |
| `video_extract_frames`                       | Извлекает N кадров из исходника или референса (`copy-this`) как PNG-вложения для визуального анализа агентом                                                                                     |
| `video_list_versions` / `video_read_version` | Читает `timeline.json`, `look.tsx`, `design.tsx`, `marks.json` и метаданные выбранной версии (`v1`, `v2`, …)                                                                                     |
| `video_write_version`                        | Валидирует `TimelineSpec` + прогоняет `checkDesign` / `compileLook` → атомарно создаёт **`vN+1`** (старые версии не перезаписываются!) и уведомляет UI открыть новую версию в Video Stage        |
| `video_render_qc`                            | Рендерит 4 контрольных кадра (`0.5s`, `3s`, `50%`, `95%`) через `renderStill` и возвращает пути к PNG, чтобы агент сам проверил наезд текста на лицо / выход за safe-zone до ответа пользователю |
| `video_export_mp4`                           | Запускает `@remotion/renderer` (`render.mjs`) для `vN` с потоковым прогрессом в UI и сохраняет `exports/vN.mp4`                                                                                  |

Дополнительно в проект кладётся системная инструкция/скилл режиссёра (`skills/video-editor/SKILL.md`):

- структура хука (первые 2 секунды без «привет, сегодня я расскажу»),
- сжатие длинных пауз и оговорок,
- правила safe-zones (TikTok / Reels / Shorts),
- обязательный проход `video_render_qc` перед сдачей версии пользователю,
- строгий запрет перезаписывать существующую версию.

---

## 6. UI/UX в `apps/web` (паттерны VBASE + T3 Code)

1. **Новая поверхность в правой панели (`RightPanelSurface: "video-stage"`):**
   - Подключается в `apps/web/src/rightPanelStore.ts` и `apps/web/src/components/RightPanelTabs.tsx` (открывается автоматически, когда агент вызывает `video_write_version`).
   - Внутри:
     - **Верхняя полоса:** переключатель версий (`v1 | v2 | v3`), переключатель оверлея safe-zone (`Off | TikTok | Reels | Shorts`), кнопка **`Export MP4`** с прогресс-баром.
     - **Центр (9:16 Stage):** sandboxed `@remotion/player` iframe + прозрачный интерактивный слой `MarksOverlay` поверх кадра.
     - **Плавающий тулбар слева от кадра:** `P` (Pin), `R` (Box), `T` (Time range на filmstrip).
     - **Низ:** кнопка Play/Pause, **Filmstrip Scrubber** (одна компактная полоса кадров с ручками диапазона `T`), таймкод (`0:03 / 0:34`), скорость (`1×`).
     - **Правый рейл внутри Stage:** список **`Marks`** (номер, кроп-превью, заметка, таймкод, `Clear`).
2. **Интеграция `Marks` с `ComposerPromptEditorTiptap.tsx`:**
   - Каждая созданная метка попадает в очередь над полем ввода (_«2 marks attached to next message»_).
   - При отправке сообщения на сервер уходят структурированный блок меток (таймкод, нормализованные координаты, произносимое слово) + PNG-скриншот кадра с нарисованным пином/боксом через `attachmentStore`.
3. **Виджет `2D Style Pad` («Drag the dot») в ленте чата:**
   - Компактная карточка под сообщением о новой версии: сетка `calmer ↔ faster` × `less ↔ more effects` (углы: `Cinematic / Hype / Podcast / Jump-cut vlog`) + кнопка **`Make vN+1`**, отправляющая структурированный промпт с новыми `StyleCoords`.
4. **Медиатека в сайдбаре (`MediaFoldersSection`):**
   - Отображается для видеопроектов в `Sidebar.tsx`: 4 папки `main`, `b-roll`, `copy-this`, `extras` + drag-and-drop импорт файлов прямо в нужную папку.

### Референсы интерфейсов (из разбора VBASE)

#### Для MVP (Шаги 5–6)

**1. Сайдбар с семантическими медиапапками (`main`, `b-roll`, `copy-this`, `extras`), проектами/тредами и промпт-композером:**

![VBASE Home & Sidebar](./references/vbase/app-home-screen.webp)

_Берём в MVP:_ структуру медиапапок в сайдбаре (особенно `copy-this` для референсов), минималистичную тёмную палитру (`#0c0c0d` / `#1c1c1e`, монохром + изумрудный акцент только для активных/позитивных состояний), выбор модели и effort в композере (в `t3code` уже есть).

**2. Главный экран монтажа (3 колонки, без NLE-таймлайна): чат + 9:16 Stage + плавающий тулбар `A/P/R/T` + filmstrip + панель `Marks`:**

![VBASE Editor Stage & Marks Empty](./references/vbase/app-2-chat-explains-the-cut-still.webp)

**3. Активная метка `Marks`, выделение отрезка времени `T` на filmstrip и очередь вложений над полем ввода (`with your next message`):**

![VBASE Editor Active Mark & Filmstrip Range](./references/vbase/app-3-draft-playing-still.webp)

_Берём в MVP:_ плавающий тулбар `P / R / T` слева от кадра 9:16, компактную полосу filmstrip с ручками диапазона, кроп-превью каждой метки в правом рейле `Marks`, авто-прикрепление меток чипами в `ComposerPromptEditorTiptap` для отправки пакетом в один ход агента.

**4. Виджет `2D Style Pad` («Drag the dot») внутри ленты чата:**

![VBASE 2D Style Pad](./references/vbase/app-4-drag-the-dot-still.webp)

_Берём в MVP (Шаг 6):_ 2D-сетку `calmer ↔ faster` × `less ↔ more effects` с 4 архетипами по углам (`Cinematic / Hype / Podcast / Jump-cut vlog`) и кнопкой `Make vN+1`.

**5. Неразрушающие версии (`v1` → `v2`) после правки пином:**

| `v1` (до правки)                                | `v2` (после правки пином)                       |
| ----------------------------------------------- | ----------------------------------------------- |
| ![Version 1](./references/vbase/version-1.webp) | ![Version 2](./references/vbase/version-2.webp) |

---

#### Для этапа V1.5 (постинг, календарь и замкнутый цикл аналитики — вне тестового MVP)

**6. Publish — превью в рамке iPhone с реальными safe-zone оверлеями платформ (`Post | Profile`) и мультиаккаунт-матрица:**

![VBASE Publish Preview](./references/vbase/app-tab-1-post-preview-still.webp)

**7. Calendar — недельная сетка с предложенными слотами и рейлом `Ready to post` (`Fill open slots`):**

![VBASE Calendar](./references/vbase/app-tab-2-calendar-still.webp)

**8. Results — тепловая карта активности (`Use as my slots`) + выжимка паттернов хитов (`Make my next video like this`):**

![VBASE Results & Closed Loop](./references/vbase/app-tab-3-results-still.webp)

---

## 7. Пошаговый план реализации (каждый шаг с проверкой)

| Шаг                                                           | Содержание                                                                                                                                                                                                                                                                                                           | Проверка готовности                                                                                                                                                                             |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **0. Подготовка и ветка**                                     | Согласовать/создать рабочую ветку (или работать в `main`), синхронизировать `origin/main`, проверить `vp env use 26.14.0` + `ffmpeg`/`ffprobe`.                                                                                                                                                                      | `vp run check` на чистом дереве проходит; dev-сервер открывается без ошибок.                                                                                                                    |
| **1. Контракты + перенос `packages/video-runtime`**           | Создать `packages/contracts/src/video.ts`. Перенести `BasaltCadence/packages/look-runtime` → `packages/video-runtime`, подключить в `pnpm-workspace.yaml`, перевести на `@t3tools/contracts/video` и `@studio/{kit,design}`, собрать `dist/preview.js`.                                                              | `vp test run packages/video-runtime packages/contracts`: проходят тесты `compileLook`, `checkDesign`, `defaultLook`, 3 встроенные дизайн-системы (`bold_creator`, `editorial`, `minimal_tech`). |
| **2. Серверный медиа-движок (`apps/server/src/video/`)**      | Реализовать `VideoMediaService` (`ffprobe`, SHA-256 кэш, 720p прокси, filmstrip-спрайт, FFmpeg аудио-мастеринг −14 LUFS + сжатие пауз), `VideoTranscribeService` (интеграция с локальным `transcribe-cpp` / word-level JSON), `VideoStore` (версии `v1/v2/...`, `code/<sha>.tsx`), HTTP Range-эндпоинты в `http.ts`. | Интеграционный тест на тестовом клипе с речью: кэш, прокси, filmstrip, валидный `transcript.json`, аудио −14 LUFS, `Range: bytes=0-1023` возвращает `206 Partial Content`.                      |
| **3. Рендер-сайдкар (`render.mjs` + `--qc-only`)**            | Подключить `VideoRenderService` поверх `packages/video-runtime/scripts/render.mjs` (очередь/прогресс/отмена/нарезка длинных сегментов) + быстрый `render_qc` (4 контрольных PNG).                                                                                                                                    | Интеграционный тест экспорта фикстуры: `exports/v1.mp4` (`1080×1920`, валидный звук, длительность совпадает с таймлайном) + 4 непустых QC PNG.                                                  |
| **4. MCP Toolkit `video_*` + скилл режиссёра**                | Реализовать 8 инструментов в `apps/server/src/mcp/toolkits/video/`, зарегистрировать в `McpHttpServer.ts`, добавить `skills/video-editor/SKILL.md`.                                                                                                                                                                  | Тест MCP toolkit + **первый headless сквозной прогон** в чате: 1 промпт → агент сам собирает `v1`, прогоняет QC-кадры и отдаёт результат.                                                       |
| **5. UI: `VideoStagePanel` + `Marks` (`P/R/T`) + `Versions`** | Добавить поверхность `video-stage` в `rightPanelStore.ts` / `RightPanelTabs.tsx`, iframe превью `@remotion/player`, оверлей safe-zones, `MarksOverlay` (`P/R/T` + авто-снятие PNG с маркером), `FilmstripScrubber`, переключатель `v1/v2` и `Export MP4`, проброс меток в `ComposerPromptEditorTiptap.tsx`.          | Browser-тесты (Vitest + Playwright) на создание `P/R/T` меток, отправку в композер, переключение версий + ручной тест: правка пином создаёт `v2` с видимым изменением в плеере.                 |
| **6. `2D Style Pad` + медиатека в сайдбаре**                  | Добавить `StylePadWidget` в `ChatView.tsx` и `MediaFoldersSection` (`main / b-roll / copy-this / extras`) в `Sidebar.tsx` с drag-and-drop импортом.                                                                                                                                                                  | Полный ручной E2E-прогон на реальном видео: импорт перетаскиванием → `v1` → правка пином (`v2`) → сдвиг точки стиля (`v3`) → экспорт `v3.mp4`.                                                  |
| **7. (Опционально, сразу после MVP) A/B Hook Branching**      | Кнопка `Fork Hook (A/B)` — запускает 2 субагента/ветки в `t3code` для генерации разных хуков/стилей и показывает их рядом для выбора победителя.                                                                                                                                                                     | Параллельный рендер `v2-hookA` и `v2-hookB` с переключением в Video Stage.                                                                                                                      |

---

## 8. Границы MVP и открытые вопросы

**Вне тестового MVP (следующий этап V1.5):**

- Автопостинг и календарь (PostForMe / TikTok / Reels / Shorts / X) и аналитика просмотров.
- Outlier-парсер конкурентов (подключаемый MCP `scout_*`).
- AI-генерация синтетических кадров/персонажей (BYOK `fal.ai` / `Replicate`).
- Веб-ссылка на ревью для клиента из Basalt Client Portal (ляжет поверх той же схемы `VideoMark`).
- Полный ребрендинг T3 Code (обязателен по [`TRADEMARK.md`](../TRADEMARK.md) перед любой публичной дистрибуцией или релизом).

**Технические риски, которые держим в уме:**

- **Remotion Company License:** перед появлением первых платящих пользователей сверить условия лицензирования на `remotion.pro` (`renderMedia` поддерживает `licenseKey`).
- **Autoplay со звуком в iframe-превью:** в обычном браузере `AudioContext` разблокируется после первого клика по Play внутри Video Stage (в Electron-оболочке `apps/desktop` ограничение можно снять флагом).
- **Точность word-level таймингов в `transcribe-cpp`:** на Шаге 2 проверить качество на русском и английском; если `transcribe-cpp` даёт только сегментные таймкоды без пословных — включить флаг `word_timestamps` / локальный `whisper-cli` (Metal).
