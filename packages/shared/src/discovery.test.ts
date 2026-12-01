import { describe, expect, it } from "vitest";
import { categorise, findPossibleDuplicates, isSameEvent, normaliseTitle, normaliseUrl } from "./discovery";

describe("dedupe", () => {
  it("normalises titles and matches the same event across sources", () => {
    expect(normaliseTitle("HackKL 2026: AI Edition!")).toBe("hackkl ai edition");
    expect(isSameEvent({ title: "Hack KL 2026", startsAt: "2026-12-01T00:00:00Z" }, { title: "hack-kl", startsAt: "2026-12-02T09:00:00Z" })).toBe(true);
    expect(isSameEvent({ title: "Hack KL", startsAt: "2026-12-01T00:00:00Z" }, { title: "Hack KL", startsAt: "2027-03-01T00:00:00Z" })).toBe(false);
    expect(isSameEvent({ title: "Hack KL" }, { title: "Hack KL", startsAt: "2026-12-01T00:00:00Z" })).toBe(false);
    expect(isSameEvent({ title: "Hack KL" }, { title: "Hack Penang" })).toBe(false);
  });

  it("normalises URLs and detects exact and possible duplicates", () => {
    expect(normaliseUrl("https://www.Example.com/event/?utm_source=x&b=2&a=1#prizes")).toBe("example.com/event?a=1&b=2");

    const db = [
      { id: "1", title: "KL AI Builders Hack 2026", url: "https://kl-ai.devpost.com/", source: "devpost", sourceId: "101", startsAt: "2026-12-10T00:00:00Z" },
      { id: "2", title: "Varsity FinTech Sprint", url: "https://luma.com/varsity-fintech", source: "my-list", sourceId: null, startsAt: null },
    ];

    const bySubdomain = findPossibleDuplicates(db, { title: "Other", url: "https://kl-ai.devpost.com/rules" });
    expect(bySubdomain).toHaveLength(1);
    expect(bySubdomain[0]).toMatchObject({ confidence: "exact", reasons: ["url"] });

    const bySimilarTitle = findPossibleDuplicates(db, { title: "Varsity FinTech Hackathon 2026", url: "https://other.example/vf" });
    expect(bySimilarTitle).toHaveLength(1);
    expect(bySimilarTitle[0]).toMatchObject({ confidence: "possible", reasons: ["similar_title"] });

    const differentEdition = findPossibleDuplicates(db, { title: "KL AI Builders Hack 2027", url: "https://kl-ai-2027.example.com", startsAt: "2027-12-10T00:00:00Z" });
    expect(differentEdition).toHaveLength(0);
  });
});

describe("categorise", () => {
  const cats = [
    { slug: "ai-ml", keywords: ["ai", "machine learning"] },
    { slug: "fintech", keywords: ["fintech", "payments"] },
    { slug: "student", keywords: ["student"] },
  ];
  it("matches whole words only", () => {
    expect(categorise("Machine Learning/AI · Beginner Friendly", cats)).toEqual(["ai-ml"]);
    expect(categorise("Payments & Student builders", cats)).toEqual(["fintech", "student"]);
    expect(categorise("Rainforest air quality", cats)).toEqual([]); // "ai" inside "rainforest"/"air" is not a match
  });
});
