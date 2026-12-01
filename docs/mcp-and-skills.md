# Connecting Claude & Gemini to HackOps (MCP & Skill)

Instead of putting a paid LLM API key inside HackOps, you can connect your own **Claude** or **Gemini** client directly to HackOps via the **MCP server** (`@hackops/mcp`) and the **Skill** (`.agents/skills/hackops-add-hackathon/SKILL.md`).

Paste any hackathon link into your chat, and your assistant will open/scrape the page, check the current HackOps database for duplicates, and save it to HackOps via `POST /hackathons`.

---

## Option A: Hosted on Render (no laptop needed)

When HackOps runs on Render (`scripts/start-hosted.mjs`), it starts the MCP server internally on `127.0.0.1:4100` and exposes it through the web app at **`https://<your-app>.onrender.com/mcp`** (Streamable HTTP).

### 1. Set environment variables in Render

In Render → your `hackops` service → **Environment**, add:

| Variable | Value |
|---|---|
| `MCP_AUTH_TOKEN` | A long random secret token (used by your AI client's `Authorization: Bearer <token>` header) |
| `HACKOPS_EMAIL` | A HackOps member's email (without two-step sign-in, or use `HACKOPS_TOKEN`) |
| `HACKOPS_PASSWORD` | That member's HackOps password |

Save and redeploy. Without `MCP_AUTH_TOKEN`, `/mcp` refuses all requests (`503`).

### 2. Connect your AI client to `https://<your-app>.onrender.com/mcp`

- **Gemini (Gemini CLI / Antigravity / Gemini Enterprise / Custom Connected Apps):**
  - **Gemini CLI:**
    ```bash
    gemini mcp add --transport http hackops https://<your-app>.onrender.com/mcp \
      --header "Authorization: Bearer <MCP_AUTH_TOKEN>"
    ```
  - **Antigravity** (`~/.gemini/config/mcp_config.json`):
    ```json
    {
      "mcpServers": {
        "hackops": {
          "url": "https://<your-app>.onrender.com/mcp",
          "headers": {
            "Authorization": "Bearer <MCP_AUTH_TOKEN>"
          }
        }
      }
    }
    ```
  - **Gemini Web (`gemini.google.com`) / Gemini Enterprise:** if your account has **Settings → Connected Apps** (Custom MCP / Streamable HTTP), add `https://<your-app>.onrender.com/mcp`. Note that consumer Gemini web rollouts vary by account/region and may require OAuth on some tiers; **Gemini CLI**, **Antigravity**, and **Claude.ai** support bearer headers directly.

- **Claude.ai Web & Mobile (Custom Connector — works anywhere without your laptop):**
  1. Go to **Settings → Connectors → Add custom connector**.
  2. Set URL to `https://<your-app>.onrender.com/mcp`.
  3. Under request headers, add `Authorization: Bearer <MCP_AUTH_TOKEN>` (with authentication set to "No sign in" / header-based).

- **Claude Code:**
  ```bash
  claude mcp add --transport http hackops https://<your-app>.onrender.com/mcp \
    --header "Authorization: Bearer <MCP_AUTH_TOKEN>"
  ```

---

## Option B: Local stdio MCP (when developing locally)

From the repo root:

```bash
pnpm install
pnpm --filter @hackops/shared build
pnpm --filter @hackops/mcp build
pnpm dev
```

Add to Claude Desktop (`claude_desktop_config.json`), Antigravity (`~/.gemini/config/mcp_config.json`), or Gemini CLI (`~/.gemini/settings.json`):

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

*(If two-step sign-in is enabled on that account, set `HACKOPS_TOKEN` to a session token instead of `HACKOPS_EMAIL`/`HACKOPS_PASSWORD`.)*

---

## Available MCP Tools

| Tool | Purpose |
|---|---|
| `inspect_hackathon_url` | Safely fetches a public hackathon link (SSRF-guarded), extracts Devpost API/HTML prizes, JSON-LD `Event`, OpenGraph meta tags, clean text, and checks the current DB for duplicates (`duplicateCheck`). |
| `check_duplicate_hackathon` | Checks the current HackOps DB for exact or possible duplicate hackathons (by URL, `sourceId`, normalized title, or similar title/date) before adding. |
| `add_hackathon` | Checks the current DB for duplicates first, then validates fields with `@hackops/shared` (`HackathonInput`) and calls `POST /hackathons`. Blocks exact duplicates and pauses on possible fuzzy duplicates (`needsConfirmation`) unless `confirmNotDuplicate: true`. |
| `update_hackathon` | Calls `PATCH /hackathons/:id` to update deadlines, prize pool, tracks, or notes. |
| `list_hackathons` | Searches/lists hackathons (`GET /hackathons`) to check if an event is already tracked. |
| `list_categories` | Lists valid HackOps category slugs. |
