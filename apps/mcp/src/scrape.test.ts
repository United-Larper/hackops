import { describe, expect, it } from "vitest";
import { extractFromHtml, inspectHackathonUrl, parsePrizeString, pointsInward } from "./scrape";

describe("scrape helpers", () => {
  it("extracts JSON-LD event fields, prize pool, and categories from general HTML", () => {
    const html = `
      <html>
        <head>
          <title>KL AI Builders Hack 2026</title>
          <meta name="description" content="Build Gemini and LLM agents in Kuala Lumpur for RM 25,000 in prizes." />
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@type": "Event",
              "name": "KL AI Builders Hack 2026",
              "startDate": "2026-12-10T09:00:00+08:00",
              "endDate": "2026-12-12T18:00:00+08:00",
              "eventAttendanceMode": "https://schema.org/OfflineEventAttendanceMode",
              "organizer": { "@type": "Organization", "name": "Malaysia AI Guild" },
              "location": {
                "@type": "Place",
                "name": "APU Campus",
                "address": { "addressLocality": "Kuala Lumpur", "addressCountry": "Malaysia" }
              }
            }
          </script>
        </head>
        <body>
          <h1>KL AI Builders Hack 2026</h1>
          <p>Total prize pool: RM 25,000. Registration closes Dec 5.</p>
        </body>
      </html>
    `;

    const res = extractFromHtml("https://example.my/kl-ai-hack", html);
    expect(res).toMatchObject({
      source: "my-list",
      title: "KL AI Builders Hack 2026",
      organizer: "Malaysia AI Guild",
      mode: "in_person",
      city: "Kuala Lumpur",
      country: "Malaysia",
      prizeAmount: 25000,
      prizeCurrency: "MYR",
    });
    expect(res.startsAt).toBe("2026-12-10T01:00:00.000Z");
    expect(res.endsAt).toBe("2026-12-12T10:00:00.000Z");
    expect(res.categories).toContain("ai-ml");
    expect(res.extractedText).toContain("Registration closes Dec 5");
  });

  it("merges Devpost API metadata and HTML prize tracks", () => {
    const html = `
      <html><body>
        <article id="prizes">
          <div id="prize_1">
            <h6 class="prize-title">Best Gemini App</h6>
            <div class="prize-value">$5,000</div>
            <p>Best use of Gemini models</p>
          </div>
        </article>
      </body></html>
    `;
    const res = extractFromHtml("https://global-ai.devpost.com/", html, {
      id: 98765,
      title: "Global AI Hack",
      url: "https://global-ai.devpost.com/",
      organization_name: "DevClub",
      displayed_location: { location: "Online" },
      submission_period_dates: "Dec 01 - Dec 15, 2026",
      themes: [{ name: "AI" }, { name: "FinTech" }],
      prize_amount: "$<span>50,000</span>",
    });

    expect(res).toMatchObject({
      source: "devpost",
      sourceId: "98765",
      title: "Global AI Hack",
      organizer: "DevClub",
      mode: "online",
      prizeAmount: 50000,
      prizeCurrency: "USD",
    });
    expect(res.prizeTracks).toEqual([
      { name: "Best Gemini App", prize: "$5,000", description: "Best use of Gemini models", entering: false },
    ]);
    expect(res.categories).toEqual(expect.arrayContaining(["ai-ml", "fintech"]));
  });

  it("parses prize strings across currencies", () => {
    expect(parsePrizeString("$10,000 in prizes")).toEqual({ amount: 10000, currency: "USD" });
    expect(parsePrizeString("RM 15k prize pool")).toEqual({ amount: 15000, currency: "MYR" });
    expect(parsePrizeString("€2,500")).toEqual({ amount: 2500, currency: "EUR" });
  });

  it("blocks private and loopback URLs", async () => {
    expect(await pointsInward("http://127.0.0.1:4000")).toBe(true);
    expect(await pointsInward("http://169.254.169.254/latest/meta-data")).toBe(true);
    await expect(inspectHackathonUrl("http://127.0.0.1:4000/health")).rejects.toThrow(/private/i);
  });
});
