import type { HackathonInput } from "./schemas";
import type { Source } from "./enums";

/** What a source fetcher returns: a hackathon ready to store, plus the raw themes used for auto-categories. */
export type ScrapedHackathon = Omit<HackathonInput, "categories" | "source" | "sourceId"> & {
  source: Exclude<Source, "demo">;
  sourceId: string;
  themes: string[];
};

export function normaliseTitle(title: string) {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(19|20)\d{2}\b/g, " ") // "Hack KL 2026" and "Hack KL" are the same event
    .replace(/\s+/g, " ")
    .trim();
}

const DAY = 86_400_000;

/** Same event listed on two sources: same normalised title and start dates within three days (or both unknown). */
export function isSameEvent(
  a: { title: string; startsAt?: Date | string | null },
  b: { title: string; startsAt?: Date | string | null },
) {
  if (normaliseTitle(a.title) !== normaliseTitle(b.title)) return false;
  if (!a.startsAt || !b.startsAt) return !a.startsAt && !b.startsAt;
  return Math.abs(new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()) <= 3 * DAY;
}

/** Category slugs whose keywords appear as whole words in the text (title, themes, organiser). */
export function categorise(text: string, categories: readonly { slug: string; keywords: readonly string[] }[]) {
  const hay = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  return categories
    .filter((c) => c.keywords.some((k) => hay.includes(` ${k.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `)))
    .map((c) => c.slug);
}

const TRACKING_PARAMS = new Set(["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "ref", "fbclid", "gclid"]);
const GENERIC_TITLE_WORDS = new Set([
  "hackathon", "hack", "hackfest", "challenge", "competition", "contest",
  "global", "international", "online", "virtual", "edition", "series",
  "the", "and", "for", "with", "of", "in", "by", "at", "to", "a",
]);

/** Canonical key for comparing hackathon URLs across www, protocol, trailing slashes, hashes, and tracking params. */
export function normaliseUrl(raw: string): string {
  try {
    const u = new URL(raw.trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    for (const k of [...u.searchParams.keys()]) {
      if (TRACKING_PARAMS.has(k.toLowerCase())) u.searchParams.delete(k);
    }
    u.searchParams.sort();
    const path = u.pathname.replace(/\/+$/, "") || "/";
    const qs = u.searchParams.toString();
    return `${host}${path}${qs ? `?${qs}` : ""}`;
  } catch {
    return raw.trim().replace(/\/+$/, "").toLowerCase();
  }
}

function devpostEventHost(raw: string): string | null {
  try {
    const host = new URL(raw.trim()).hostname.toLowerCase();
    return host.endsWith(".devpost.com") && host !== "www.devpost.com" ? host : null;
  } catch {
    return null;
  }
}

function meaningfulTokens(title: string): string[] {
  return [...new Set(normaliseTitle(title).split(" ").filter((w) => w && !GENERIC_TITLE_WORDS.has(w)))];
}

function datesClearlyDifferent(a?: Date | string | null, b?: Date | string | null): boolean {
  if (!a || !b) return false;
  return Math.abs(new Date(a).getTime() - new Date(b).getTime()) > 14 * DAY;
}

export type DuplicateCandidate = {
  title: string;
  url: string;
  source?: string | null;
  sourceId?: string | null;
  startsAt?: Date | string | null;
};

export type DuplicateReason = "source_id" | "url" | "same_event" | "same_title" | "similar_title";

export type DuplicateMatch<T extends DuplicateCandidate> = {
  existing: T;
  confidence: "exact" | "possible";
  reasons: DuplicateReason[];
};

/**
 * Checks a candidate hackathon against existing DB records for exact or fuzzy duplicates.
 * Exact matches share source+sourceId, canonical URL (or Devpost event subdomain), or isSameEvent.
 * Possible matches share normalized titles or strongly overlapping title tokens without conflicting dates.
 */
export function findPossibleDuplicates<T extends DuplicateCandidate>(
  existingList: readonly T[],
  candidate: Partial<DuplicateCandidate>,
): DuplicateMatch<T>[] {
  const candUrl = candidate.url ? normaliseUrl(candidate.url) : null;
  const candDevpost = candidate.url ? devpostEventHost(candidate.url) : null;
  const candNormTitle = candidate.title ? normaliseTitle(candidate.title) : "";
  const candTokens = candidate.title ? meaningfulTokens(candidate.title) : [];

  const matches: DuplicateMatch<T>[] = [];
  for (const existing of existingList) {
    const reasons: DuplicateReason[] = [];
    if (candidate.sourceId && candidate.source && existing.source === candidate.source && existing.sourceId === candidate.sourceId) {
      reasons.push("source_id");
    }
    if (candUrl && existing.url) {
      const exDevpost = devpostEventHost(existing.url);
      if (normaliseUrl(existing.url) === candUrl || (candDevpost && exDevpost && candDevpost === exDevpost)) {
        reasons.push("url");
      }
    }
    if (candidate.title && isSameEvent({ title: existing.title, startsAt: existing.startsAt }, { title: candidate.title, startsAt: candidate.startsAt })) {
      reasons.push("same_event");
    }
    if (!datesClearlyDifferent(existing.startsAt, candidate.startsAt) && candNormTitle) {
      const exNormTitle = normaliseTitle(existing.title);
      if (exNormTitle && exNormTitle === candNormTitle) {
        if (!reasons.includes("same_event")) reasons.push("same_title");
      } else if (candTokens.length >= 2) {
        const exTokens = meaningfulTokens(existing.title);
        if (exTokens.length >= 2) {
          const exSet = new Set(exTokens);
          const inter = candTokens.filter((t) => exSet.has(t)).length;
          const union = new Set([...candTokens, ...exTokens]).size;
          const minLen = Math.min(candTokens.length, exTokens.length);
          if (inter / union >= 0.6 || (minLen >= 2 && inter === minLen)) {
            reasons.push("similar_title");
          }
        }
      }
    }
    if (reasons.length) {
      const exact = reasons.some((r) => r === "source_id" || r === "url" || r === "same_event");
      matches.push({ existing, confidence: exact ? "exact" : "possible", reasons });
    }
  }
  return matches.sort((a, b) => (a.confidence === b.confidence ? 0 : a.confidence === "exact" ? -1 : 1));
}
