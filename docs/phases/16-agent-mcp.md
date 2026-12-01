# 16: HackOps for coding agents

## Design

The team does its hackathon work in coding agents (Claude Code and similar); the web app is the dashboard. This phase makes HackOps a second front door for those agents. Each teammate connects their own agent, signs in as themselves from inside it, and the agent can read progress, pick up the next open task, claim it, finish it with a handoff note, and assign people. Several agents work on one hackathon at once: when one finishes a task, the tasks it was blocking open up for the others.

`apps/mcp` already exists (1 Dec 2026): stdio and Streamable HTTP modes, five intake tools (`inspect_hackathon_url`, `check_duplicate_hackathon`, `add_hackathon`, `update_hackathon`, `list_hackathons`, `list_categories`) and a skill in `.agents/skills/hackops-add-hackathon/`. Its HTTP mode signs in with one member's email and password from environment variables, behind one shared `MCP_AUTH_TOKEN`, so every change made through it is logged under that one member. This phase keeps its tools and replaces how it is reached and signed in to.

### Decisions

- **One hosted endpoint, `https://<SITE_URL>/mcp`, signed in through OAuth from the agent.** A teammate runs `claude mcp add --transport http hackops https://<SITE_URL>/mcp`, then `/mcp` → Authenticate. A browser opens on HackOps; if they aren't signed in they sign in as usual (password, two-step code, the same lockout); they approve the agent; the agent receives its own tokens. No member credential sits in an environment variable or a config file, and each connected agent can be disconnected on its own. This is the MCP authorization flow (OAuth 2.1 with PKCE, protected-resource metadata, dynamic client registration), so Claude Code, Claude Desktop, claude.ai connectors and Gemini CLI all speak it without HackOps-specific setup.
  - Rejected: a personal token pasted into `claude mcp add --header`. Less work, but the token lives in a config file, it doesn't expire on its own, and the team asked for sign-in from the agent.
  - Rejected: the current shared `MCP_AUTH_TOKEN` plus one member's password. It attributes everyone's changes to one person.
- **The MCP endpoint is served by the API process, not a third process.** The Render free instance has 512 MB and already runs Next and Nest. `apps/mcp` exports `createHackopsMcpServer`; the API mounts it at `POST /mcp` in stateless Streamable HTTP mode with JSON responses (no SSE), so it passes through a Next rewrite like `/calendar.ics` does. The API stays on 127.0.0.1; Next rewrites only `/mcp`, `/.well-known/oauth-*`, `/authorize`, `/token`, `/register` and `/revoke` to it.
- **Tools stay a thin client over the API.** Each `/mcp` request builds a `HackopsClient` with the caller's own bearer token and calls the API's routes on 127.0.0.1, so validation, the activity log (under the signed-in member) and the stage rule stay in one place. No business rule lives in `apps/mcp`.
  - Known compromise: this forwards the caller's token to the API, which the MCP spec warns against for third-party APIs. Here the API is the same server, on the same origin, issuing the token itself, and it can't be reached from outside except through the rewrites above. If the API is ever exposed directly, bind tokens to the `/mcp` resource and check it.
- **An agent's access token is a `Session` row.** `AuthMiddleware` already accepts any live session, so nothing changes there except the `WWW-Authenticate: Bearer resource_metadata="…"` header on a 401 for `/mcp`. A new `AgentGrant` row (member, client, hashed refresh token, `lastBriefedAt`) owns the agent's sessions. Access tokens live 1 hour; refresh tokens 30 days and rotate on every use. Disconnecting deletes the grant and its sessions. Changing your password or turning two-step on already signs out other sessions; it now also deletes your grants.
- **OAuth endpoints come from the SDK.** `@modelcontextprotocol/sdk` 1.32's `mcpAuthRouter` serves the metadata, `/register`, `/authorize`, `/token` and `/revoke`, checks redirect URIs (loopback on any port) and PKCE, and rate-limits each endpoint. HackOps writes only the provider: where clients, codes, grants and tokens live, and the approval step. Hand-written OAuth is where security bugs hide, and the SDK follows the spec as it changes.
  - It turns on open CORS for those endpoints. That's an accepted, narrow exception to the CORS rule (AGENTS.md): they use no cookies and return no member data, so a page calling them from a browser can do nothing curl can't.
  - Behind Next every request comes from 127.0.0.1, so the rate limits key on the client address header (`CLIENT_ADDRESS_HEADER` on Render), as the sign-in lockout does.
- **Approval happens in the web app.** `GET /authorize` validates the request and redirects to the web page `/connect?…`. That page needs a normal web session (so sign-in, two-step and lockout are the existing ones), shows the agent's name and its redirect host, and has Approve and Cancel. Approve is a server action calling `POST /oauth/consent`, which issues a one-time code (5 minutes, hashed) and returns the redirect URL. Redirect URIs must be `http://127.0.0.1:*`, `http://localhost:*` or `https://`.
- **Task dependencies are a self-relation.** `Task.blockedBy Task[]` (Prisma implicit many-to-many), so deleting a task removes its links instead of leaving dangling ids in an array. A task is unblocked when every blocker is `done`; that's computed in the query (`blockedBy: { every: { status: "done" } }`), never stored. Blockers must be on the same hackathon, and a link that would make a cycle is refused (400).
- **Claiming is one conditional `UPDATE`.** `POST /hackathons/:id/tasks/:taskId/claim` sets `status = 'doing'` and `assigneeId = me` only where the task is still `todo`, unassigned or already mine, and has no blocker that isn't `done`, in a single raw SQL statement. Exactly one of two racing agents gets the row; the other gets 409 "already taken" and asks for the next task. Raw SQL because Prisma may split a relation-filtered `updateMany` into a select then an update, which would let both through. ⚠ Verify by logging the SQL if you try `updateMany` first.
- **Agents pick from the pool.** `GET /me/next-tasks` returns `todo` tasks that are unblocked and unassigned or assigned to me, on hackathons I'm assigned to, earliest due first. A task assigned to someone else is never offered: the lead's assignment wins.
- **Repo-aware.** `next-tasks` and the briefing take an optional `repo` URL and match it against `Project.repoUrl` on the hackathon's linked project, so an agent working in a repo sees that hackathon's work first without being told an id.
- **The briefing is pull, not push.** `GET /me/briefing` returns: activity on my hackathons since the grant's `lastBriefedAt` (or the last 24 hours), written by others; tasks newly unblocked for me; my tasks due in the next 48 hours. Calling it moves `lastBriefedAt`. Updates reach a teammate's agent when it starts a session or finishes a task, not the instant they happen. Live push into a session depends on each client and isn't in this phase.
- **Skills ship as MCP prompts.** Teammates work in their hackathon repos, not this one, so a skill file in `.agents/skills/` never reaches them. MCP prompts arrive with the server and show up as slash commands (`/mcp__hackops__start`, `/mcp__hackops__finish`) in every connected client with nothing to install. `start`: briefing, pick the next task, claim it, read its handoff notes. `finish`: mark the task done, post a handoff note naming what's now possible and linking the commit or PR. The existing intake skill stays where it is for people working inside this repo.
- **The commit or PR link goes in the handoff note**, not a new `Task` field. The activity log already shows notes in the workspace. Add a field only if the web app needs to show it on the task itself.
- **Tools return hand-picked fields.** Like the portfolio, each new tool maps only what an agent needs (task id, title, status, assignee name, due date, hackathon title, blockers, recent notes). No member contact or sign-up fields, decision notes, retro text or result notes, because an agent's output ends up in commits, PRs and chat logs.

### New MCP tools

| Tool | API |
|---|---|
| `briefing` | `GET /me/briefing?repo=` |
| `next_tasks` | `GET /me/next-tasks?repo=` |
| `claim_task` | `POST /hackathons/:id/tasks/:taskId/claim` |
| `update_task` | `PATCH /hackathons/:id/tasks/:taskId` (status, assignee, due date, blockers) |
| `add_task` | `POST /hackathons/:id/tasks` |
| `post_note` | `POST /hackathons/:id/notes` |
| `set_team` | `PUT /hackathons/:id/team` |
| `move_stage` | `POST /hackathons/:id/stage` |

Prompts: `start`, `finish`.

### Out of this phase

- Slack, email or push to teammates who are away from their agent (`docs/spec.md` keeps chat and email reminders out).
- Live push into a running agent session.
- Agents splitting or re-ordering tasks on their own; they can add tasks and set blockers like a person can.
- A task description field; handoff notes carry the context for now.

## Implementation

### 16.1 Schema
Files: `apps/api/prisma/schema.prisma`, a new migration made with `prisma migrate diff … --script` (no `migrate dev`).
- `Task.blockedBy Task[] @relation("TaskBlocks")` and its back side `blocks`.
- `AgentClient`: `id`, `name`, `redirectUris String[]`, `createdAt`. Made by dynamic registration.
- `AgentGrant`: `id`, `memberId`, `clientId`, `refreshHash @unique`, `refreshExpiresAt`, `lastBriefedAt?`, `createdAt`, `lastUsedAt`. Cascades from Member and AgentClient.
- `AgentCode`: `codeHash @id`, `grant fields` (memberId, clientId, redirectUri, codeChallenge), `expiresAt`. One use.
- `Session.grantId?` → `AgentGrant`, cascade, so disconnecting removes the agent's sessions.
Check: `pnpm check` (runs the migration in the `test` schema).

### 16.2 Shared
Files: `packages/shared/src/schemas.ts` (`blockedByIds` on `TaskInput` and `TaskPatch` through `patchOf()`; `NextTasksQuery`, `BriefingQuery` with optional `repo` URL; OAuth consent input), `dto.ts` (`AgentTaskDto`, `BriefingDto`, `AgentGrantDto`), tests.
Check: `pnpm --filter @hackops/shared build` and its tests.

### 16.3 API: dependencies, claim, next tasks, briefing (with tests)
Files: `hackathons.controller.ts` (blockers on add and update, same hackathon, cycle check over that hackathon's tasks; the claim route), a new `agent.controller.ts` (`GET /me/next-tasks`, `GET /me/briefing`), `mappers.ts` (`toAgentTaskDto`, hand-picked), `app.module.ts`.
Tests, one per rule:
- Two claims on the same task at once: exactly one 200 and one 409.
- A blocked task isn't in `next-tasks`; it appears once its blocker is `done`, and claiming it before then is 409.
- A blocker link that closes a cycle is 400.
- The briefing leaves out my own activity and moves `lastBriefedAt`.
Check: `pnpm check`.

### 16.4 API: OAuth (with tests)
Files: `auth.ts` (`PUBLIC` gains the OAuth and metadata routes, each with its reason; the `/mcp` 401 carries `resource_metadata`), a new `oauth.ts` (the provider over Prisma, mounted with `mcpAuthRouter` in `app.module.ts` ahead of `AuthMiddleware`; `POST /oauth/consent` for the web approval), `auth.controller.ts` (password change and two-step on also delete the member's grants).
Rules:
- PKCE `S256` only; codes are single use and expire in 5 minutes.
- Refresh tokens rotate; presenting an old one deletes the whole grant (it was copied).
- `AgentClient` rows with no grant after 24 hours are deleted on the next registration, so open registration can't fill the database.
- No CORS on any of these: agents call them from their own process, not from a web page.
Tests: a full code exchange with the right and the wrong verifier; a code used twice; refresh rotation and reuse; a password change ends the agent's access; `/mcp` without a token answers 401 with the metadata header.
Check: `pnpm check`.

### 16.5 MCP server
Files: `apps/mcp/package.json` (`exports` for `createHackopsMcpServer` and `HackopsClient`), `src/client.ts` (a token per instance; drop the email and password login), `src/server.ts` (the new tools and the two prompts), `src/index.ts` (stdio stays for local development against a local API; the standalone HTTP mode and `MCP_AUTH_TOKEN` go), a new `apps/api/src/mcp.controller.ts` (`POST /mcp`: stateless transport, JSON responses, a client per request with the caller's token), root `package.json` (`build` builds `@hackops/mcp` before `api`).
Tests: in `apps/mcp`, each new tool sends the right request and returns only the hand-picked fields.
Check: `pnpm check`, then `pnpm build`.

### 16.6 Web
Files: `next.config.ts` (rewrites for `/mcp`, `/.well-known/oauth-protected-resource/:path*`, `/.well-known/oauth-authorization-server`, `/authorize`, `/token`, `/register`, `/revoke`), `app/connect/page.tsx` (approve or cancel), `lib/actions.ts` (`approveAgent`, `disconnectAgent`), settings (a "Connected agents" list: agent name, connected, last used, Disconnect), the task list in the workspace (a "blocked by" picker and a Blocked label).
Check: `pnpm --filter web typecheck`, `pnpm --filter web build`, `impeccable detect --json` on the changed files. Then, locally, connect Claude Code with `claude mcp add --transport http hackops http://localhost:3200/mcp`, authenticate, and run `/mcp__hackops__start`.

### 16.7 Docs and hosting
Files: `docs/mcp-and-skills.md` (rewritten: one `claude mcp add` line per client and the sign-in steps; local stdio as a development note only), `README.md`, `AGENTS.md` (the OAuth routes are public by design; tools return hand-picked fields), `docs/README.md` (tick 16), this file's "As built".
Prod: deploy, connect Claude Code on two teammates' machines to the Render URL, claim the same task from both, and check the activity log names each of them.

## Known limits

- ponytail: updates are pulled at session start and after each finished task, not pushed. Upgrade: server-to-client notifications or a client hook, once the agents the team uses support it.
- ponytail: an agent's token works on every API route the member could use, not just the agent tools, because the API sits behind the same origin. Upgrade: a scope on `Session` and a check in `AuthMiddleware`, if the API is ever reachable directly.
- ponytail: the cycle check loads all of a hackathon's tasks. Fine for tens of tasks.

## As built

- 16.1: `prisma migrate diff --from-migrations` needs a shadow database in Prisma 7, so the migration was generated by applying the existing migrations to a scratch Postgres and diffing `--from-config-datasource`; a second diff after applying it is empty. In the implicit `_TaskBlocks` table, `A` is the blocked task and `B` its blocker. Nothing reads the table directly; code goes through `blockedBy`.
- 16.2: `AgentQuery.repo` is a plain string, not a URL, so SSH remotes (`git@github.com:team/app.git`) work; `repoKey()` turns either form into `github.com/team/app` (with a test). `ConsentInput.approve` (default true) came with the web's Cancel.
- 16.3: the claim is Prisma's conditional `updateMany`, not raw SQL. Its SQL, checked in the Postgres log, is one `UPDATE … WHERE id = $1 AND status = 'todo' AND (assigneeId IS NULL OR assigneeId = $2)`, and in the race test both agents reach it from separate connections; it's also the pattern `spend()` uses for two-step codes. The blocker and team checks run just before it in the same transaction. Claiming also needs an assignment on the hackathon (403 otherwise). With a `repo` nobody linked, `next-tasks` and the briefing fall back to all your active hackathons rather than showing nothing.
- 16.4: the SDK router mounts through `OAuthMiddleware` in `AppModule`, ahead of `AuthMiddleware`. Nest trims `req.url` for middleware mounted on a pattern, so the middleware hands the router `originalUrl` and restores it. Clients register as public (`token_endpoint_auth_method: none`); a secret the SDK generates is dropped. The rate limits key on `CLIENT_ADDRESS_HEADER` or the last `x-forwarded-for` entry, with the library's IP checks off (`validate: false`) because the key isn't a raw IP. Revocation is supported (`/revoke`). Moved from the plan: the open-CORS exception is now written into AGENTS.md.
- 16.5: `@hackops/mcp`'s entry is `dist/server.js` (it re-exports `HackopsClient`), and the root `build`, `check` and `dev` scripts build it before the API. The email and password login, the standalone HTTP mode and `MCP_AUTH_TOKEN` are gone; stdio stays for local development with `HACKOPS_TOKEN`. Extra tools beyond the plan: `hackathon_overview` (an agent needs the team's member ids and the handoff notes) and `list_members` (for `set_team`). `/mcp` answers `GET` and `DELETE` with 405. An API test connects a real MCP client to `/mcp` and checks a claim is logged under the agent's member.
- 16.6: `/connect` sits outside the app shell like sign-in; its Cancel sends `access_denied` back to the agent. The blocked-by picker is a checkbox list in the task's edit dialog (not on the add form); cards show "Waiting on …" while any blocker isn't done. Checked in the browser against a local build on Postgres 17: sign-in kept the `/connect` link through `next`, approving redirected to the agent's loopback address with the code and state, a stand-in agent exchanged the code and used `/mcp` (prompts, `next_tasks`, `claim_task`, `post_note`, `hackathon_overview`), and Settings listed and disconnected it. `impeccable detect` raised only the 34px heading, which matches the sign-in page.
- 16.7: docs rewritten (`docs/mcp-and-skills.md`, README, AGENTS.md). Still to do: deploy, connect Claude Code on two teammates' machines to the Render address, claim the same task from both, and check the activity log names each of them. `render.yaml` needs no change: the API already gets `SITE_URL` and `CLIENT_ADDRESS_HEADER`.
