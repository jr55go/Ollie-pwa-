# Permission Model

Authorization is enforced in service code and SQL predicates. UI hiding is not a control.

## Default privacy rules

1. Journal entries are private to the owner.
2. Connected-application records are private to the owner.
3. Personal insights and recommendations are private to the owner.
4. Personal AI memory and assistant context are private to the owner.
5. Friendship does not grant access to another user's personal records.
6. Circle membership does not grant access to personal records.
7. Public content requires an explicit publish action (`published_at` set by the owner).
8. Users can revoke shares, connector grants, and public publishing.
9. AI cannot copy private information into circle or public contexts. Circle and discovery agents query only circle-scoped or published rows.

## Resource ownership

- Personal resources (`journal_entries`, `daily_check_ins`, `personal_*`, `imported_records`, `personal_insights`) are readable and writable only when `owner_id = session.user_id`.
- Shared circle resources require an active `circle_members` row and the permission bit for that action.
- Public resources are readable when published. Draft or private rows never appear in Explore queries.

## Circle roles

| Role | Capabilities |
| --- | --- |
| owner | settings, roles, membership, delete circle, all member actions |
| admin | membership, moderation inside the circle, all member actions |
| member | messages, polls, votes, activities, goals, challenges, circle AI |
| guest | read explicitly shared content and events; no default posting |

`circle_permissions` can override posting, inviting, and AI use without changing the role enum.

## Sharing

A personal goal or experiment becomes visible to a circle only after the owner writes a `circle_shares` row. Revocation deletes that row. Circle AI may read shared rows and circle-native rows (messages, polls, activities, shared interests members opted to show the circle). It never reads journals, health imports, or private insights.

## Invitations

Invite tokens are random, stored hashed, and checked for expiry, revocation, and remaining uses. Accepting an invite creates membership or friendship only; it does not copy personal data.

## Blocks and reports

A block hides search, friend requests, and direct interaction. Reports create moderation records. Explore posts from blocked users are omitted for the blocker.
