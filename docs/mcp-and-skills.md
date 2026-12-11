# Connecting a coding agent to HackOps

Work on your hackathons from Claude Code (or another agent that speaks MCP): catch up on what teammates did, pick an open task, claim it, finish it with a handoff note, assign people and move stages. Your agent signs in as you, so everything it does shows in the activity log under your name.

HackOps serves this at `https://<your HackOps address>/mcp`. Locally that's `http://localhost:3200/mcp` (`pnpm dev` from the repo root).

## Connect

### Claude Code

```bash
claude mcp add --transport http hackops https://<your HackOps address>/mcp
```

Then in Claude Code run `/mcp`, pick **hackops** and choose **Authenticate**. A browser opens on HackOps: sign in as usual (password, and your authenticator code if you turned two-step on), then choose **Connect**. The browser goes back to Claude Code and you're done. Settings in HackOps shows the same command with your address filled in.

### Claude Desktop and claude.ai

**Settings → Connectors → Add custom connector**, paste the `/mcp` address, and connect. The same HackOps sign-in and approval page opens.

### Other agents

Any client that supports remote MCP servers over Streamable HTTP with OAuth connects the same way: give it the `/mcp` address and let it open the browser to sign in. claude.ai and other cloud clients need the hosted address; they can't reach `localhost`.

Nothing secret goes in any agent's settings: no password, no token. Access tokens last an hour and renew themselves; an agent that hasn't been used for 30 days has to sign in again.

### Disconnecting

HackOps **Settings → Coding agents** lists every agent you've connected, with **Disconnect**. Changing your password or turning on two-step sign-in also disconnects all of them.

## Working with it

Two prompts come with the server, so there's nothing else to install. In Claude Code they're slash commands:

- `/mcp__hackops__start`: reads this repo's git remote, gives you a briefing (what teammates did since you last asked, what's newly open, what's due in 48 hours), suggests the next task, claims it, and reads the handoff notes.
- `/mcp__hackops__finish`: marks your task done, posts a short handoff note with the commit or PR link, and shows what's open next.

How tasks flow between teammates' agents:

- A task can **wait on** other tasks of the same hackathon (set it in the task's edit dialog, or with `update_task`). It isn't offered or claimable until they're all done.
- `next_tasks` offers tasks that are `todo`, unblocked, and unassigned or already yours, on the hackathons you're on (Registered or Building). With your repo's remote it shows that hackathon first; link the repo on the hackathon's project for that.
- `claim_task` sets a task to `doing` and assigns it to you. If two agents claim the same task at once, exactly one gets it; the other is told it's already taken and picks another.
- Updates arrive when your agent asks (at the start of a session and after each finished task). They aren't pushed into a running session.

## Tools

| Tool | What it does |
|---|---|
| `briefing` | What changed on your hackathons since this agent last asked, what's open for you, what's due soon |
| `next_tasks` | Tasks you can start now |
| `claim_task` | Take a task (`doing`, assigned to you) |
| `hackathon_overview` | Deadlines, team with member ids, every task with its blockers, the latest handoff notes |
| `update_task` | Status, title, assignee, due date, or what it waits on |
| `add_task` | A new task, optionally waiting on others |
| `post_note` | A handoff note on the hackathon |
| `list_members` | Member ids, names, skills and preferred roles |
| `set_team` | Replace a hackathon's lineup (you must be in it; you become accountable) |
| `move_stage` | Move a hackathon to another stage (Registered adds the standard tasks; Results needs a result) |
| `inspect_hackathon_url` | Fetch a public hackathon page and extract its details, checking for duplicates |
| `check_duplicate_hackathon` | Check HackOps for a hackathon that's already tracked |
| `add_hackathon` | Add a hackathon (blocks exact duplicates, asks about likely ones) |
| `update_hackathon` | Change a hackathon's dates, prize, tracks or details |
| `list_hackathons` | Search the hackathons in HackOps |
| `list_categories` | The category slugs HackOps uses |

Tools return only what an agent needs. Member contact and sign-up details, decision notes, retro text and results never reach it, because an agent's output ends up in commits, pull requests and chat logs.

The intake skill for people working inside this repo stays in `.agents/skills/hackops-add-hackathon/`.

## Local development (stdio)

For an agent that can't connect to a remote server, or to work on the tools themselves against a local API:

```bash
pnpm --filter @hackops/shared build && pnpm --filter @hackops/mcp build
HACKOPS_API_URL=http://127.0.0.1:4000 HACKOPS_TOKEN=<a session token of your own> node apps/mcp/dist/index.js
```

`HACKOPS_TOKEN` is for a local API only. Never put a password, or a token for the hosted HackOps, in an environment variable or an MCP config file.

## How it works

The API serves `/mcp` (stateless Streamable HTTP, JSON answers) and the OAuth endpoints (`/.well-known/oauth-*`, `/register`, `/authorize`, `/token`, `/revoke`) through the MCP SDK's `mcpAuthRouter`; the web app forwards those paths to it, and approval happens on the web app's `/connect` page. Design and decisions: [phases/16-agent-mcp.md](phases/16-agent-mcp.md).
