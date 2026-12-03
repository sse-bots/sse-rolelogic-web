# What changed

## New: Create & Edit panel pages
- `/dashboard/[guildId]/panels/new` and `/dashboard/[guildId]/panels/[panelId]/edit`
- Fields change with the panel type (emoji → emoji+role only; buttons; dropdown) as the bot defines them.
- Validation matches the bot (and is enforced again on the server): emoji format, unique emoji/roles,
  20-reaction limit, 25-role limit, 5 dropdown groups, group consistency, 700-char plain-message description,
  embed/message length, roles must exist and be below the bot.
- Reaction Panels tab is now a list: Edit / Duplicate / Open in Discord / Delete (in-app confirm),
  real sync status, failure reason and Retry.

## Mobile fixes
- Added a mobile menu (Home / Dashboard / Invite were unreachable under `md`).
- App-launcher and user menus no longer render off-screen on phones.
- Server-switcher dropdown no longer hides under the cards (stacking-context bug).
- Dashboard top bar / tabs no longer overflow on small and medium widths.
- Inputs are 16px on phones (iOS Safari no longer zooms in on focus).
- Orbit: rings/pills sized per breakpoint (pills were clipped and off-ring at `sm`+), tap to inspect (hover-only before).
- Audit lists no longer overflow with long IDs; touch-size icon buttons; toast is fixed to the bottom of the screen.
- `overflow-x` on both html and body (broke the sticky navbar) → body only; `dvh` instead of `100vh`.

## Dark / light theme
- Native `<select>` lists were unreadable in dark mode (`color-scheme` fix).
- Removed white-on-light text in cards/chips; no more dark flash for light-theme users.

## Functional bugs
- A failed background refresh replaced the entire dashboard with an error; now it shows a toast.
- Autorole selections were wiped by each background refresh; deleted ("ghost") roles are now dropped on save.
- Sync polling ran forever when the bot was offline; stalled jobs are now detected.
- Logic Studio: editing a rule whose target role became unavailable showed a blank select.
- Errors from reconcile / duplicate / delete were silently ignored.

## Security
- Panel API now verifies the channel and every role belong to *this* server (previously a crafted request could
  make the bot post into another server's channel).
- Autorole API validates roles against the real server.
- Open redirect via `/\host` in the sign-in `next` parameter fixed.
- Expired SSE tokens now return 401 ("sign in again") instead of a misleading "you need permission" error.

## Bot (cogs/reaction_roles.py) – two tiny patches
- Panels created from the website start as `pending_<id>`; restoring them on startup raised an error. They are now skipped until published.
- `/reactionroles add` now enforces Discord's 20-reaction limit for emoji panels.

---

# v1.2 — Grouped logic rules

## New: Create & Edit logic pages
- `/dashboard/[guildId]/logics/new` and `/dashboard/[guildId]/logics/[logicId]/edit`
- A rule is now a list of **condition groups**. Each group has its **own AND / OR** that applies only to the
  roles inside it, a **rename** option (click the name) and a **drag handle** to reorder (mouse, touch, or
  ↑/↓ keys on the handle). Groups are combined with one rule-level AND / OR, e.g.
  `(@Artist AND @Streamer) OR (@Staff OR @Booster)`.
- Live "How this rule reads" diagram and a "Test a member" simulator that shows which groups match.
- Logic Studio tab is now a list (pause / edit / delete with in-app confirm) that links to the new pages.
- The same role may appear in more than one group, e.g. `(A AND B) OR (A AND C)`.

## API
- `GET /api/guilds/[guildId]/logics[?id=]` (new): roles, bot permissions, the rule being edited, existing names.
- `POST` / `PATCH` accept `groups` + `groupOperator`. The old `operator` + `conditionRoleIds` body still works
  (stored as one group). All routes keep the v1.1 scope guard.
- Rules created before this version open as a single group named "Conditions" — no migration needed.

## Bot (apply together with the website)
- `services/rolelogic_engine.py`: grouped evaluation (`matches_roles`); rules without `groups` behave exactly as before.
- `bot.py`: deleting a role also removes it from groups and drops groups that become empty.
- `cogs/rolelogic.py`: `/logic list` shows groups; `/logic edit` refuses rules with 2+ groups (edit them on the
  dashboard) and keeps single-group dashboard rules consistent.
