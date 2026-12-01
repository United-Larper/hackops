# Connecting Claude & Gemini to HackOps (MCP & Skill)

Instead of putting a paid LLM API key inside HackOps, you can connect your own **Claude** or **Gemini** client directly to HackOps via the local **MCP server** (`@hackops/mcp`) and the **Skill** (`.agents/skills/hackops-add-hackathon/SKILL.md`).

Paste any hackathon link into your chat, and your assistant will open/scrape the page, extract the title, prize pool, deadlines, format, and tracks, and save it to HackOps via `POST /hackathons`.

## 1. Build HackOps & the MCP server

From the repo root:

```bash
pnpm install
pnpm --filter @hackops/shared build
pnpm --filter @hackops/mcp build
```

Make sure HackOps API is running locally (default `http://127.0.0.1:4000`):

```bash
pnpm dev
```

### Credentials

Every write to HackOps requires a signed-in member session:

- **Option A (email + password):** set `HACKOPS_EMAIL` and `HACKOPS_PASSWORD`. The MCP server signs in via `POST /auth/login` and refreshes automatically.
- **Option B (session token, needed if 2FA / two-step sign-in is enabled):** log in once via `POST /auth/login` and set `HACKOPS_TOKEN`.

---

## 2. Connect your AI client

### Claude Desktop (local stdio MCP)

Edit your Claude Desktop config (`%APPDATA%\Claude\claude_desktop_config.json` on Windows, `~/Library/Application Support/Claude/claude_desktop_config.json` on macOS):

```json
{
  "mcpServers": {
    "hackops": {
      "command": "node",
      "args": ["C:/Users/adamamzar/Documents/personal/hackops/apps/mcp/dist/index.js"],
      "env": {
        "HACKOPS_API_URL": "http://127.0.0.1:4000",
        "HACKOPS_WEB_URL": "http://localhost:3200",
        "HACKOPS_EMAIL": "you@example.com",
        "HACKOPS_PASSWORD": "your-password"
      }
    }
  }
}
```

Restart Claude Desktop. You will see the `hackops` tools (`inspect_hackathon_url`, `add_hackathon`, `update_hackathon`, `list_hackathons`, `list_categories`).

### Claude.ai Web (Custom Connector via Streamable HTTP)

Claude.ai's web **Connectors** feature connects to remote **Streamable HTTP** MCP URLs over HTTPS:

1. Start the MCP server in HTTP mode with a shared secret:
   ```bash
   MCP_AUTH_TOKEN="choose-a-strong-random-token" HACKOPS_EMAIL="you@example.com" HACKOPS_PASSWORD="your-password" pnpm --filter @hackops/mcp start:http
   ```
   This listens on `http://127.0.0.1:4100/mcp`.
2. Expose it over HTTPS with a tunnel (for example `cloudflared tunnel --url http://127.0.0.1:4100`).
3. In Claude.ai → **Settings → Connectors → Add custom connector**, paste `https://<your-tunnel-domain>/mcp` and configure the bearer token (`MCP_AUTH_TOKEN`).

### Claude Code

```bash
claude mcp add hackops \
  -e HACKOPS_API_URL=http://127.0.0.1:4000 \
  -e HACKOPS_WEB_URL=http://localhost:3200 \
  -e HACKOPS_EMAIL=you@example.com \
  -e HACKOPS_PASSWORD=your-password \
  -- node C:/Users/adamamzar/Documents/personal/hackops/apps/mcp/dist/index.js
```

### Gemini CLI & Antigravity (stdio MCP + Skill)

- **Skill:** `.agents/skills/hackops-add-hackathon/SKILL.md` is discovered automatically when you open this repository in Antigravity or Gemini CLI.
- **MCP (Antigravity):** add to `~/.gemini/config/mcp_config.json` (or **MCP Servers** settings):
  ```json
  {
    "mcpServers": {
      "hackops": {
        "command": "node",
        "args": ["C:/Users/adamamzar/Documents/personal/hackops/apps/mcp/dist/index.js"],
        "env": {
          "HACKOPS_API_URL": "http://127.0.0.1:4000",
          "HACKOPS_WEB_URL": "http://localhost:3200",
          "HACKOPS_EMAIL": "you@example.com",
          "HACKOPS_PASSWORD": "your-password"
        }
      }
    }
  }
  ```
- **MCP (Gemini CLI):** add the same `hackops` entry under `mcpServers` in `~/.gemini/settings.json`.
- **Note on Gemini web (`gemini.google.com`):** consumer Gemini web chat does not currently support custom MCP connectors; use **Gemini CLI** or **Antigravity** (both sign in with your Google/Gemini subscription—no Gemini API key needed).

---

## 3. Available MCP Tools

| Tool | Purpose |
|---|---|
| `inspect_hackathon_url` | Safely fetches a public hackathon link (SSRF-guarded), extracts Devpost API/HTML prizes, JSON-LD `Event`, OpenGraph meta tags, clean text, and checks the current DB for duplicates (`duplicateCheck`). |
| `check_duplicate_hackathon` | Checks the current HackOps DB for exact or possible duplicate hackathons (by URL, `sourceId`, normalized title, or similar title/date) before adding. |
| `add_hackathon` | Checks the current DB for duplicates first, then validates fields with `@hackops/shared` (`HackathonInput`) and calls `POST /hackathons`. Blocks exact duplicates and pauses on possible fuzzy duplicates (`needsConfirmation`) unless `confirmNotDuplicate: true`. |
| `update_hackathon` | Calls `PATCH /hackathons/:id` to update deadlines, prize pool, tracks, or notes. |
| `list_hackathons` | Searches/lists hackathons (`GET /hackathons`) to check if an event is already tracked. |
| `list_categories` | Lists valid HackOps category slugs. |
