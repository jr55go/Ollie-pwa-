# API Contracts

All authenticated routes require the `ollie_session` HTTP-only cookie. JSON request and response bodies. Errors: `{ "error": string }` with 4xx/5xx.

Unauthenticated callers receive `401`. Authenticated callers who lack scope receive `403` or `404` (missing and forbidden personal records both return `404` to avoid leaking existence).

## Auth and profile

| Method | Path | Body / query | Result |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | email, password, username, displayName | session + user |
| POST | `/api/auth/login` | email, password | session + user |
| POST | `/api/auth/demo` | username | session for a seed account |
| POST | `/api/auth/logout` | | clears session |
| GET | `/api/auth/me` | | current user + profile |
| PATCH | `/api/profile` | displayName, bio, interests, discoverable | profile |
| POST | `/api/onboarding` | interests, privacy, skip flags | marks onboarding complete |

## My Ollie

| Method | Path | Notes |
| --- | --- | --- |
| GET/POST | `/api/journal` | list (search `q`) / create text or voice entry |
| GET/PATCH/DELETE | `/api/journal/:id` | owner only |
| GET/POST | `/api/checkins` | optional daily check-in |
| GET/POST | `/api/goals` | private by default; optional `shareCircleId` |
| PATCH | `/api/goals/:id` | owner only |
| GET | `/api/insights` | evidence-backed insights for the owner |
| POST | `/api/insights/refresh` | recompute from stored records |
| POST | `/api/insights/:id/correct` | user correction of an AI interpretation |
| GET | `/api/recommendations` | |
| POST | `/api/recommendations/:id` | `{ action: accept \| dismiss \| modify }` |
| GET/POST | `/api/experiments` | Life Experiments |
| GET/PATCH | `/api/experiments/:id` | |
| POST | `/api/experiments/:id/reflect` | reflection + result |
| POST | `/api/assistant` | `{ message }` personal assistant |
| GET | `/api/home` | dashboard aggregate |

## Friends and invitations

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/friends` | friends, incoming, outgoing |
| GET | `/api/friends/search?q=` | username; display name only if discoverable |
| POST | `/api/friends/requests` | `{ username }` |
| POST | `/api/friends/requests/:id/:action` | accept, decline, cancel |
| DELETE | `/api/friends/:userId` | |
| POST | `/api/blocks` | `{ userId }` |
| POST | `/api/reports` | `{ targetType, targetId, reason }` |
| GET/POST | `/api/invitations` | create link with expiry, max uses |
| POST | `/api/invitations/:id/revoke` | |
| POST | `/api/invites/:token/accept` | redeem if unexpired, unrevoked, under limit |

## Circles

| Method | Path | Notes |
| --- | --- | --- |
| GET/POST | `/api/circles` | list memberships / create |
| GET/PATCH | `/api/circles/:id` | members only; settings need owner/admin |
| POST | `/api/circles/:id/members` | invite friend or username |
| PATCH | `/api/circles/:id/members/:userId` | role / remove |
| GET/POST | `/api/circles/:id/messages` | `after` cursor for live polling |
| POST | `/api/circles/:id/messages/:mid/react` | |
| GET/POST | `/api/circles/:id/polls` | |
| POST | `/api/circles/:id/polls/:pid/vote` | `{ optionId }` |
| GET/POST | `/api/circles/:id/activities` | |
| GET/POST | `/api/circles/:id/goals` | |
| GET/POST | `/api/circles/:id/challenges` | |
| POST | `/api/circles/:id/ai` | circle assistant; authorized circle data only |
| POST | `/api/circles/:id/share` | explicit share of a personal goal or experiment |

## Explore

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/explore` | communities, events, activities, discoverable people |
| POST | `/api/explore/communities` | create public community |
| GET | `/api/explore/communities/:id` | |
| POST | `/api/explore/communities/:id/join` | |
| POST | `/api/explore/communities/:id/posts` | members |
| POST | `/api/explore/profile` | explicit publish / unpublish |
| GET/POST | `/api/explore/events` | |

## Connections, privacy, system

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/connections` | catalog + account status + DGX summary |
| POST | `/api/connections/:provider/connect` | starts honest connect flow |
| POST | `/api/connections/:provider/sync` | synthetic or manual import |
| POST | `/api/connections/:provider/disconnect` | revoke + optional delete imports |
| POST | `/api/connections/:provider/import` | manual records |
| GET | `/api/privacy` | inventory, grants, AI permissions |
| PATCH | `/api/privacy` | update grants / AI flags |
| GET | `/api/privacy/audit` | owner audit log |
| GET | `/api/privacy/export` | JSON export of owner data |
| POST | `/api/privacy/delete` | delete account and derived personal data |
| GET/PATCH | `/api/notifications` | inbox + preferences |
| GET | `/api/system/health` | app + database |
| GET | `/api/system/dgx-status` | DGX Spark diagnostics (no secrets) |
