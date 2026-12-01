import { lookup } from "node:dns/promises";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { Agent } from "undici";
import { CATEGORIES, categorise, type Mode, type PrizeTrack, type Source } from "@hackops/shared";

const USER_AGENT = "HackOps-MCP/0.1 (+https://github.com/United-Larper/hackops)";
const MAX_REDIRECTS = 5;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_TEXT = 12_000;

const PRIVATE = new BlockList();
const inward = (a: { address: string; family: number }) => PRIVATE.check(a.address, a.family === 6 ? "ipv6" : "ipv4");
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
] as const) {
  PRIVATE.addSubnet(net, bits, "ipv4");
}
for (const [net, bits] of [
  ["::", 127],
  ["fc00::", 7],
  ["fe80::", 10],
  ["64:ff9b::", 96],
  ["2002::", 16],
] as const) {
  PRIVATE.addSubnet(net, bits, "ipv6");
}

/** Checks whether a URL resolves to a private/loopback/link-local address. */
export async function pointsInward(url: string): Promise<boolean> {
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
  const family = isIP(host);
  const addresses = family ? [{ address: host, family }] : await lookup(host, { all: true });
  return addresses.some(inward);
}

const guardedLookup: LookupFunction = (host, options, done) => {
  lookup(host, { ...options, all: true }).then(
    (all) => {
      if (!all.length || all.some(inward)) {
        return done(Object.assign(new Error(`${host} points at a private address`), { code: "EPRIVATE" }), "", 4);
      }
      if (options.all) return done(null, all as never);
      done(null, all[0].address, all[0].family);
    },
    (e: NodeJS.ErrnoException) => done(e, "", 4),
  );
};

const guarded = new Agent({ connect: { lookup: guardedLookup } });

async function safeFetch(rawUrl: string, accept = "*/*"): Promise<{ finalUrl: string; text: string }> {
  let current = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const parsed = new URL(current);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error(`Unsupported URL protocol: ${parsed.protocol}`);
    }
    if (await pointsInward(current)) {
      throw new Error("Refusing to fetch private or local network address");
    }
    const res = await fetch(current, {
      redirect: "manual",
      headers: { "user-agent": USER_AGENT, accept },
      signal: AbortSignal.timeout(15_000),
      dispatcher: guarded,
    } as RequestInit);

    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel();
      const loc = res.headers.get("location");
      if (!loc) throw new Error(`Redirect (${res.status}) with no Location header`);
      current = new URL(loc, current).href;
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error(`${parsed.host} returned HTTP ${res.status}`);
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) {
      throw new Error(`Response exceeded ${MAX_BYTES} bytes`);
    }
    return { finalUrl: current, text: new TextDecoder("utf-8", { fatal: false }).decode(buf) };
  }
  throw new Error("Too many redirects");
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(Number.parseInt(n, 16)));
}

export function plainText(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function visibleText(html: string): string {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ");
  return plainText(cleaned).slice(0, MAX_TEXT);
}

function metaContent(html: string, key: string): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([\\s\\S]*?)["'][^>]*>`, "i"),
    new RegExp(`<meta[^>]+content=["']([\\s\\S]*?)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`, "i"),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return decodeEntities(m[1]).trim() || null;
  }
  return null;
}

export function parseDevpostPrizes(html: string): PrizeTrack[] {
  const section = html.split('id="prizes"')[1]?.split("</article>")[0] ?? "";
  return section
    .split(/ id="prize_\d+">/)
    .slice(1)
    .map((chunk) => ({
      name: plainText(chunk.match(/class="prize-title">([\s\S]*?)<\/h6>/)?.[1] ?? ""),
      prize: plainText(chunk.match(/class="prize-value">([\s\S]*?)<\/div>/)?.[1] ?? "") || null,
      description: plainText(chunk.match(/<p>([\s\S]*?)<\/p>/)?.[1] ?? "") || null,
      entering: false,
    }))
    .filter((t) => t.name)
    .slice(0, 50);
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function parseDevpostPeriod(text: string): { start: string; end: string } | null {
  const m = text.trim().match(/^([A-Za-z]{3}) (\d{1,2})(?:, (\d{4}))? - (?:([A-Za-z]{3}) )?(\d{1,2}), (\d{4})$/);
  if (!m) return null;
  const [, m1, d1, y1, m2, d2, y2] = m;
  const endMonth = MONTHS.indexOf((m2 ?? m1).slice(0, 3).toLowerCase());
  const startMonth = MONTHS.indexOf(m1.slice(0, 3).toLowerCase());
  if (startMonth < 0 || endMonth < 0) return null;
  const endYear = Number(y2);
  const startYear = y1 ? Number(y1) : startMonth > endMonth ? endYear - 1 : endYear;
  return {
    start: new Date(Date.UTC(startYear, startMonth, Number(d1))).toISOString(),
    end: new Date(Date.UTC(endYear, endMonth, Number(d2), 23 + 5, 59)).toISOString(),
  };
}

export function parsePrizeString(raw: string): { amount: number | null; currency: string | null } {
  const text = plainText(raw);
  const match = text.match(/(MYR|RM|SGD|S\$|CAD|AUD|A\$|USD|\$|€|EUR|£|GBP|₹|INR)\s*([0-9][0-9,]*(?:\.\d+)?)\s*([kK])?/);
  if (!match) return { amount: null, currency: null };
  const [, sym, numRaw, suffix] = match;
  let amount = Number(numRaw.replace(/,/g, ""));
  if (!Number.isFinite(amount) || amount <= 0) return { amount: null, currency: null };
  if (suffix) amount *= 1000;
  amount = Math.round(amount);

  const upper = sym.toUpperCase();
  const currency =
    upper === "MYR" || upper === "RM"
      ? "MYR"
      : upper === "SGD" || upper === "S$"
        ? "SGD"
        : upper === "CAD"
          ? "CAD"
          : upper === "AUD" || upper === "A$"
            ? "AUD"
            : upper === "€" || upper === "EUR"
              ? "EUR"
              : upper === "£" || upper === "GBP"
                ? "GBP"
                : upper === "₹" || upper === "INR"
                  ? "INR"
                  : "USD";
  return { amount, currency };
}

type JsonLdLocation =
  | {
      "@type"?: string;
      name?: string;
      address?: { addressLocality?: string; addressCountry?: string | { name?: string } } | string;
    }
  | string;

type JsonLdEvent = {
  name?: string;
  startDate?: string;
  endDate?: string;
  description?: string;
  eventAttendanceMode?: string;
  organizer?: { name?: string } | { name?: string }[] | string;
  location?: JsonLdLocation | JsonLdLocation[];
};

function findEventJsonLd(html: string): JsonLdEvent | null {
  const blocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  const visit = (node: unknown): JsonLdEvent | null => {
    if (!node || typeof node !== "object") return null;
    if (Array.isArray(node)) {
      for (const item of node) {
        const hit = visit(item);
        if (hit) return hit;
      }
      return null;
    }
    const obj = node as Record<string, unknown>;
    const type = obj["@type"];
    const types = Array.isArray(type) ? type : [type];
    if (types.some((t) => typeof t === "string" && /event|hackathon/i.test(t))) {
      return obj as JsonLdEvent;
    }
    if (obj["@graph"]) return visit(obj["@graph"]);
    return null;
  };
  for (const [, raw] of blocks) {
    try {
      const hit = visit(JSON.parse(raw));
      if (hit) return hit;
    } catch {
      // Ignore malformed JSON-LD blocks on third-party pages.
    }
  }
  return null;
}

export type DevpostApiItem = {
  id: number;
  title: string;
  url: string;
  organization_name: string | null;
  displayed_location?: { location?: string };
  submission_period_dates?: string;
  themes?: { name: string }[];
  prize_amount?: string;
};

export type ScrapedPreview = {
  source: Exclude<Source, "demo">;
  sourceId: string | null;
  url: string;
  title: string | null;
  organizer: string | null;
  mode: Mode;
  city: string | null;
  country: string | null;
  startsAt: string | null;
  endsAt: string | null;
  registrationClosesAt: string | null;
  submissionDueAt: string | null;
  judgingAt: string | null;
  prizeAmount: number | null;
  prizeCurrency: string | null;
  teamSizeMax: number | null;
  eligibility: string | null;
  prizeTracks: PrizeTrack[];
  categories: string[];
  extractedText: string;
  notes: string[];
};

const isDevpostUrl = (u: URL) => u.hostname === "devpost.com" || u.hostname.endsWith(".devpost.com");
const isMlhUrl = (u: URL) => u.hostname === "mlh.com" || u.hostname.endsWith(".mlh.com");

function toIsoOrNull(v?: string | null): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function extractFromHtml(url: string, html: string, devpostHit?: DevpostApiItem | null): ScrapedPreview {
  const u = new URL(url);
  const source: Exclude<Source, "demo"> = isDevpostUrl(u) ? "devpost" : isMlhUrl(u) ? "mlh" : "my-list";
  const ld = findEventJsonLd(html);

  const pageTitle = plainText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "") || null;
  const ogTitle = metaContent(html, "og:title");
  const ogDesc = metaContent(html, "og:description") ?? metaContent(html, "description");
  const ogSite = metaContent(html, "og:site_name");

  const title = (devpostHit?.title ? plainText(devpostHit.title) : null) ?? (ld?.name ? plainText(ld.name) : null) ?? ogTitle ?? pageTitle;

  let organizer: string | null = devpostHit?.organization_name ? plainText(devpostHit.organization_name) : null;
  if (!organizer && ld?.organizer) {
    const org = Array.isArray(ld.organizer) ? ld.organizer[0] : ld.organizer;
    organizer = typeof org === "string" ? plainText(org) : org?.name ? plainText(org.name) : null;
  }
  if (!organizer && ogSite && !/devpost|luma|eventbrite/i.test(ogSite)) organizer = ogSite;

  let mode: Mode = "online";
  let city: string | null = null;
  let country: string | null = null;

  if (devpostHit?.displayed_location?.location) {
    const loc = plainText(devpostHit.displayed_location.location);
    if (loc.toLowerCase() === "online") {
      mode = "online";
    } else {
      mode = "in_person";
      city = loc;
      if (/malaysia/i.test(loc)) country = "Malaysia";
    }
  } else if (ld?.eventAttendanceMode) {
    if (/Mixed/i.test(ld.eventAttendanceMode)) mode = "hybrid";
    else if (/Offline/i.test(ld.eventAttendanceMode)) mode = "in_person";
    else mode = "online";
  }

  if (!city && ld?.location) {
    const locs = Array.isArray(ld.location) ? ld.location : [ld.location];
    const place = locs.find((l) => typeof l === "string" || l["@type"] !== "VirtualLocation");
    const hasVirtual = locs.some((l) => typeof l === "object" && l["@type"] === "VirtualLocation");
    if (place) {
      if (mode === "online") mode = hasVirtual ? "hybrid" : "in_person";
      if (typeof place === "string") {
        city = plainText(place);
      } else {
        const addr = place.address;
        if (typeof addr === "string") {
          city = plainText(addr);
        } else if (addr) {
          city = addr.addressLocality ? plainText(addr.addressLocality) : place.name ? plainText(place.name) : null;
          const c = typeof addr.addressCountry === "string" ? addr.addressCountry : addr.addressCountry?.name;
          country = c ? plainText(c) : null;
        } else if (place.name) {
          city = plainText(place.name);
        }
      }
    }
  }

  const period = devpostHit?.submission_period_dates ? parseDevpostPeriod(devpostHit.submission_period_dates) : null;
  const startsAt = period?.start ?? toIsoOrNull(ld?.startDate);
  const endsAt = period?.end ?? toIsoOrNull(ld?.endDate);
  const submissionDueAt = period?.end ?? endsAt;

  const text = visibleText(html);
  const prizeFromApi = devpostHit?.prize_amount ? parsePrizeString(devpostHit.prize_amount) : { amount: null, currency: null };
  const prizeFromText = prizeFromApi.amount ? prizeFromApi : parsePrizeString(`${ogDesc ?? ""} ${text.slice(0, 3000)}`);

  const prizeTracks = source === "devpost" ? parseDevpostPrizes(html) : [];
  const themes = devpostHit?.themes?.map((t) => plainText(t.name)) ?? [];
  const categories = categorise([title ?? "", organizer ?? "", ogDesc ?? "", ...themes, text.slice(0, 2000)].join(" "), CATEGORIES);

  const notes: string[] = [];
  if (!submissionDueAt) notes.push("Submission/registration deadlines were not found in structured metadata; check extractedText.");
  if (!prizeFromText.amount) notes.push("Prize pool amount was not auto-detected; check extractedText.");
  if (!text) notes.push("Page returned minimal visible text (it may be client-side rendered).");

  return {
    source,
    sourceId: devpostHit ? String(devpostHit.id) : null,
    url: devpostHit?.url ?? url,
    title,
    organizer,
    mode,
    city,
    country,
    startsAt,
    endsAt,
    registrationClosesAt: null,
    submissionDueAt,
    judgingAt: null,
    prizeAmount: prizeFromText.amount,
    prizeCurrency: prizeFromText.currency,
    teamSizeMax: null,
    eligibility: null,
    prizeTracks,
    categories,
    extractedText: text,
    notes,
  };
}

async function lookupDevpostApi(targetUrl: URL): Promise<DevpostApiItem | null> {
  if (!isDevpostUrl(targetUrl)) return null;
  const sub = targetUrl.hostname.endsWith(".devpost.com") ? targetUrl.hostname.replace(/\.devpost\.com$/, "") : "";
  const query = sub && sub !== "www" ? sub : targetUrl.pathname.split("/").filter(Boolean)[0] ?? "";
  if (!query) return null;
  try {
    const api = `https://devpost.com/api/hackathons?search=${encodeURIComponent(query)}&per_page=10`;
    const { text } = await safeFetch(api, "application/json");
    const data = JSON.parse(text) as { hackathons?: DevpostApiItem[] };
    const wantHost = targetUrl.hostname.toLowerCase();
    return (
      data.hackathons?.find((h) => {
        try {
          return new URL(h.url).hostname.toLowerCase() === wantHost;
        } catch {
          return false;
        }
      }) ?? null
    );
  } catch {
    return null;
  }
}

/** Fetches a public hackathon page safely and extracts structured fields + clean text for the AI client. */
export async function inspectHackathonUrl(rawUrl: string): Promise<ScrapedPreview> {
  const { finalUrl, text } = await safeFetch(rawUrl, "*/*");
  const finalParsed = new URL(finalUrl);
  const devpostHit = await lookupDevpostApi(finalParsed);
  return extractFromHtml(finalUrl, text, devpostHit);
}
