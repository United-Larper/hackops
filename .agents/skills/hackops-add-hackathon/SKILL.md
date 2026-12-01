---
name: hackops-add-hackathon
description: >-
  Add a hackathon to HackOps from a user-provided URL. Use when the user pastes
  a hackathon link (Devpost, MLH, Luma, Eventbrite, university/company page) and
  asks to save, import, or track it in HackOps with its title, prize pool,
  deadlines, format, and tracks.
---

# Add a Hackathon to HackOps from a URL

Follow these steps whenever the user shares a hackathon link to add to HackOps.

## 1. Extract the hackathon details

- **If the `hackops` MCP server is connected:** call `inspect_hackathon_url` with the link.
- **Otherwise:** fetch the page (or open it in a browser if JS-rendered) and read its title, organizer, format (`online`, `in_person`, `hybrid`), location (`city`, `country`), dates (`startsAt`, `endsAt`, `registrationClosesAt`, `submissionDueAt`, `judgingAt`), prize pool (`prizeAmount` integer + 3-letter `prizeCurrency`), `teamSizeMax`, `eligibility`, and `prizeTracks`.

Do not invent missing facts. If `inspect_hackathon_url` returns partial metadata, read `extractedText` carefully to fill in deadlines, prize pool, mode, eligibility, and team size. If a critical field (such as `mode`) is still ambiguous, ask the user briefly or note what was left `null`.

## 2. Check current DB for duplicates & pick categories

- `inspect_hackathon_url` automatically checks the current HackOps DB and returns `duplicateCheck` (`hasExactDuplicate`, `hasPossibleDuplicate`, `matches`).
- **Without MCP (or before calling `POST /hackathons`):** call `GET $HACKOPS_API_URL/hackathons` (or `check_duplicate_hackathon` via MCP) and check for matching URL, `sourceId`, normalized title, or similar title/date before sending a create request.
- If an **exact** duplicate exists, stop and show the existing hackathon link (`/h/<id>`) instead of sending `POST /hackathons`. If a **possible** fuzzy duplicate exists, confirm with the user first (or pass `confirmNotDuplicate: true` in `add_hackathon` only after confirming it is a separate event).
- Valid category slugs (`list_categories`): `ai-ml`, `web3`, `fintech`, `healthtech`, `sustainability`, `edtech`, `gaming`, `smart-city`, `open`, `student`, `corporate`. Leave `categories` empty to let HackOps auto-categorise from the title/organizer/eligibility.

## 3. Save to HackOps

- **Via MCP:** call `add_hackathon` with the extracted fields (`source`: `"devpost"` for Devpost links, `"mlh"` for MLH links, `"my-list"` otherwise).
- **Via HTTP API (without MCP):**
  1. Sign in with `POST $HACKOPS_API_URL/auth/login` (`{ "email", "password" }`) to obtain a bearer `token` (default API: `http://127.0.0.1:4000`).
  2. `POST $HACKOPS_API_URL/hackathons` with `Authorization: Bearer <token>` and JSON matching `HackathonInput` (`packages/shared/src/schemas.ts`).

If the API returns `409 Conflict`, report that the hackathon is already tracked (including its existing ID/workspace link) and offer to update it with `update_hackathon` (`PATCH /hackathons/:id`) if new details were found.

## 4. Confirm to the user

Reply concisely with:
- Title, format/location, prize pool, key deadlines, and auto-assigned categories
- Clickable link to the HackOps workspace (`/h/<id>`)
