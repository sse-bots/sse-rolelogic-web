# SSE RoleLogic Web

Next.js 15 + TypeScript + MongoDB web dashboard for the **SSE RoleLogic** Discord bot.

## Features
- **Interactive Role Orbit Solar System UI:** Visualize Autoroles (inner orbit), Conditional RoleLogic `AND`/`OR` rules (middle orbit), Reaction Role panels (outer orbit), and the bot's Discord **Hierarchy Ceiling** live from your server's real roles and colours.
- **Conditional RoleLogic Studio:** Create, edit, pause/resume, delete, dry-run simulate, and reconcile `AND`/`OR` role automation rules (`role_logics`).
- **Autorole Manager:** Configure instant new-member role assignment with hierarchy safety checks (`rolelogic_autoroles`).
- **Reaction Roles Panels:** the **Reaction Panels** tab lists your panels (with live sync status, retry, duplicate, delete). Creating and editing happen on their own pages:
  - `/dashboard/<server>/panels/new` — create a panel
  - `/dashboard/<server>/panels/<panelId>/edit` — edit a panel
  The form adapts to the panel type, exactly like the bot's `/reactionroles` commands:
  - **Emoji reactions** → only an **emoji** and a **role** per entry (max 20, Discord's reaction limit)
  - **Buttons** → role, button text, optional emoji, plus selection groups (one role / several roles)
  - **Dropdown menus** → role, option text, optional emoji, description, and groups (each group = one menu, max 5)
  Every panel supports Embed / Plain style and shows a live Discord preview.
- **Safeguard & Ownership Audit:** Inspect bot-managed assignments (`rolelogic_managed_assignments`, `reaction_role_assignments`) and live bot sync jobs (`rolelogic_web_sync`).
- **SSE Accounts SSO:** Sign in once with `sse-account.vercel.app` using `openid profile email offline_access sse:servers sse:roles`.

## Setup
1. Register an OAuth app in **SSE Accounts → Developers → OAuth / SSO Apps**:
   - Redirect URI: `https://your-domain.vercel.app/api/auth/callback/sse`
   - Scopes: `openid profile email offline_access sse:servers sse:roles`
   - Check **Trusted First-Party SSE Website** and **Show in SSE App Launcher & Homepage**.
2. Add the environment variables from `.env.example` to Vercel.
3. Add `cogs/web_sync.py` (included in the bot sync patch) to your `sse-rolelogic` Python bot so web panel creates/edits/deletes and manual reconciliations sync to Discord within 5 seconds.

### Logic rules with groups
Rules are built from **condition groups**. AND / OR inside a group applies only to that group's roles; the groups are
then combined with one rule-level AND / OR. Create and edit them at `/dashboard/<server>/logics/new` and
`/dashboard/<server>/logics/<id>/edit`. **The bot must be updated too** (it evaluates the rules).

### Reaction roles: extra options
Emoji, button and dropdown panels support: `:emoji_name:` emoji, min/max per group, an optional automatic role list,
adding roles to an **existing message** (paste its link), **send now or save as draft**, **send again**
(the previous message stops working), and **pause / resume** (per panel or all). The bot must be updated too.
