# Архитектура и навигация по коду

Web и mobile используют общий NestJS API и одну модель данных. При изменении контракта проверять сервер и обе клиентские реализации. Каждый из трёх проектов имеет собственные package.json и lock-файл.

## Web — client/src

| Путь | Ответственность |
|---|---|
| app/(main), app/(auth), app/(admin) | App Router, пользовательские, auth и административные страницы |
| app/layout.tsx, app/globals.css | Корневой layout, глобальные цвета и типографика |
| components/ui | Общие компоненты shadcn/ui |
| components/layout, components/modals, components/providers | Компоновка, диалоги, Query и глобальные провайдеры |
| components/features/ads, categories, filter, search | Объявления, каталог, фильтры и поиск |
| components/features/auth, user, sellers | Авторизация, профиль и продавцы |
| components/features/messages, notifications, support | Коммуникации и поддержка |
| components/features/admin, dealer-feeds, site-settings | Администрирование, фиды и настройки |
| shared/api, shared/fetch | HTTP-клиент и обработка ошибок |
| shared/utils, shared/constants, shared/hooks, store | Общая логика и состояние |

Каталог — app/(main)/catalog/[[...slug]]/page.tsx. Карточки и редактирование — app/(main)/ads/[id]. SEO — app/sitemap.ts, app/robots.ts, shared/utils/metadata.ts и json-ld.ts. Учитывать границы серверных и клиентских компонентов Next.js.

## Mobile — mobile/src

| Путь | Ответственность |
|---|---|
| app, app/_layout.tsx | Expo Router, экраны, навигация |
| features/ad-form, ad-detail, ads, my-ads | Создание, редактирование, просмотр и управление объявлениями |
| features/categories, catalog, filters, search, address | Каталог, фильтрация, поиск и география |
| features/auth, profile, sellers | Авторизация, профиль и продавцы |
| features/messages, notifications, push, support, promote-ad | Коммуникации, поддержка и продвижение |
| shared/components, shared/hooks, shared/constants, shared/icons | Переиспользуемые элементы UI |
| global.css | Тема и Uniwind/Tailwind классы |
| lib/api/api-client.ts, lib/auth/session-token-storage.ts | API и сессия |
| lib/query, providers, config/env.ts | Кэш, провайдеры, конфигурация |

Expo Router отвечает за навигацию. app.json, metro.config.js и config plugins описывают нативную конфигурацию. Нативные API проверять по mobile/AGENTS.md. Expo Web помогает проверить компоненты, но не заменяет тестирование Android/iOS.

## Backend — server/src

NestJS модули обычно содержат controller, service, module, DTO и тесты. main.ts настраивает ValidationPipe, middleware, Redis-backed session, порт APPLICATION_PORT. app.module.ts собирает модули.

| Модули | Ответственность |
|---|---|
| ads, categories, search | Объявления, жизненный цикл, каталог и семантический поиск |
| auth, session, user, registration-attempts, security-events | Авторизация, сессии, пользователи, аудит |
| ad-reports, seller-reports, seller-reviews, blocked-users, admin-dashboard | Жалобы, отзывы, модерация и админ-панель |
| conversations, notifications, push, support | Чаты, уведомления, push, поддержка |
| ad-bumps, ad-services, premium, dealer-feeds | Продвижение, premium, дилерские предложения |
| file, prisma, redis, cache, config, site-settings | Файлы, доступ к БД, кэш и настройки |

Сайт использует cookie-сессии, мобильный клиент — токен сессии (server/src/session/session-token.ts). Сервер проверяет права и роль. User, Account, Token содержат чувствительные поля, HTTP-проекции должны исключать их явно.

## Данные

Источник истины — server/prisma/schema.prisma. Миграции — server/prisma/migrations, Prisma Client — server/src/generated, PrismaService использует POSTGRES_URI. Не редактировать generated.

- User, UserPhone, Account, Token, PersonalDataConsent, RegistrationAttempt, UserSecurityEvent — аккаунты и безопасность.
- Category, CategoryFeature, CategoryTerm, Ad, Favorite, RuCity — каталог, объявления, избранное, города. Category хранит статус, доступность выбора, версию, алиасы и ссылку перенаправления.
- AdReport, AdView, AdViewDaily, SellerReview, SellerReport, SellerSanction — модерация и статистика.
- AdBump, AdServicePurchase, PremiumPurchase, DealerFeed, DealerSubscription — коммерческие функции.
- Conversation, Message, Notification, SupportGuest, PushDevice, ChatEmailReminder — коммуникации.

Правила каталога — [CATALOG.md](CATALOG.md). Команды — [DEVELOPMENT.md](DEVELOPMENT.md).
