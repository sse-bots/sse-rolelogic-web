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

---

# v1.3 — Reaction roles update (all changes are reaction roles only)

1. **`:emoji_name:`** works. Type `:pog:` and it becomes this server's custom emoji (`<:pog:id>`, animated ones
   `<a:name:id>`); standard shortcodes like `:fire:` also work. Typing `:po` suggests matching server emoji and the
   picker has a "This server" tab. Unknown names give a clear error. Also works in `/reactionroles add`.
2. **Min / max** per group on every panel type (including emoji). "At least" blocks removing a role that would
   drop a member below the minimum; "At most" caps selections. The message heading shows it ("Choose 1–3").
   For emoji panels the bot keeps the role if a reaction is removed below the minimum.
3. **Removed the label/id text.** The embed footer (`<mode> role selection`) is gone, and audit-log reasons no longer
   contain the panel id (`SSE Reaction Roles`). See the note in the hand-over about what I could not find.
4. **Automatic role list is optional** ("Keep the list" / "Remove it"). Format: `**Default**` then one line per role.
   The limit hint only appears when the group is actually restricted.
5. **Double emoji fixed.** A role named `🎮 Gamer` with the emoji 🎮 shows `Gamer` (list, buttons, dropdown options, preview).
6. **Add to an existing message.** Paste a message link; the dashboard fetches and previews it. Emoji reactions work on
   any message; buttons/dropdowns only on messages the bot sent (a Discord rule) — enforced with a clear message.
   The message text is never changed; deleting the panel removes only the roles, not your message.
   Also `/reactionroles attach`.
7. **Send now or save as draft** (all panel types). Drafts are stored only; "Send" posts them.
8. **Send again.** Posts a new message; the previous message stops working (buttons/menus removed, reactions cleared,
   clicks rejected). Optionally pick another channel and delete the old message. Also `/reactionroles resend`.
9. **Pause / resume** one panel or **Pause all / Resume all**. Paused panels grey out buttons and menus, ignore
   (and remove) reactions, and never give or remove roles. Also `/reactionroles pause` and `resume`.

## API
- `POST /panels`: `showRoleList`, `sendNow`, `attach: {channelId, messageId}`; options accept `min_select` and `:name:`.
- `PATCH /panels` actions: `update`, `duplicate`, `send`, `resend`, `set_active`, `set_active_all`.
- `GET /panels/message` (new): look up a message for attaching. `GET /panels` now also returns `emojis`.
- New sync job `panel_resend`; `panel_delete` now carries `attached`.

## Bot (deploy together with the website; bot first)
- New `helpers/rr_text.py`; `cogs/reaction_roles.py` and `cogs/web_sync.py` updated.
- Panels created before this version keep working unchanged (missing fields default to: active, sent, list shown, no minimum).

## Fixes found while testing
- Reactions on a re-synced attached message are added in the panel's order (a set was shuffling them).
- The "Remove" button on existing-message panels now has the matching accessible name.

---

# v1.3.1 — Bug-fix pass

- **Orbit:** hovering the stage no longer un-pauses an orbit paused with the Pause button.
- **Server list:** servers beyond the first 200 the bot is in are now found (was capped, showing "bot not installed");
  Discord rate limits (429) are retried once instead of returning empty data.
- **Server picker:** "no results" message when a search matches nothing; sign-in card follows the light theme.
- **Panel editor:** opening an attached-message panel no longer counts as "unsaved changes".
- **Duplicate panel:** duplicating a draft keeps it a draft (it used to post to Discord immediately).
- **Logic API:** a legacy `operator`-only PATCH is no longer silently ignored.
- **Editors / dashboard:** no flash of an empty error card while redirecting to sign-in; `next` is URL-encoded.
- **Confirm dialog:** no longer re-steals focus on every parent render.
- **Theme:** localStorage access is guarded; toggle has no side effects inside a state updater.
- **Logout:** cookie is cleared with the same attributes it was set with.
- **New:** `GET /api/health` (referenced by the scope guard and route scanner but missing).
- **Light theme:** error card text on the dashboard is readable.
- **Unsaved changes:** the logic and panel editors now ask before leaving through any in-app link (navbar, logo, server switcher), not just on reload/close.
