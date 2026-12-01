import type { HackathonDto, HackathonInput, HackathonPatch, WorkspaceDto } from "@hackops/shared";

export type HackopsClientConfig = {
  apiUrl: string;
  webUrl: string;
  token?: string;
  email?: string;
  password?: string;
};

export class HackopsApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly body?: unknown,
  ) {
    super(message);
  }
}

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): HackopsClientConfig {
  return {
    apiUrl: (env.HACKOPS_API_URL || "http://127.0.0.1:4000").replace(/\/+$/, ""),
    webUrl: (env.HACKOPS_WEB_URL || "http://localhost:3200").replace(/\/+$/, ""),
    token: env.HACKOPS_TOKEN?.trim() || undefined,
    email: env.HACKOPS_EMAIL?.trim() || undefined,
    password: env.HACKOPS_PASSWORD || undefined,
  };
}

/** HTTP client for the HackOps NestJS API. Handles bearer token or email/password session login. */
export class HackopsClient {
  private sessionToken: string | null;
  private expiresAt = 0;
  private loginFailed = false;

  constructor(private readonly cfg: HackopsClientConfig = configFromEnv()) {
    this.sessionToken = cfg.token ?? null;
    if (this.sessionToken) this.expiresAt = Number.MAX_SAFE_INTEGER;
  }

  workspaceUrl(id: string) {
    return `${this.cfg.webUrl}/h/${id}`;
  }

  private async login(): Promise<string> {
    if (!this.cfg.email || !this.cfg.password) {
      throw new Error(
        "HackOps credentials are missing. Set HACKOPS_TOKEN, or set HACKOPS_EMAIL and HACKOPS_PASSWORD in your MCP env.",
      );
    }
    if (this.loginFailed) {
      throw new Error(
        "Previous HackOps login failed; check HACKOPS_EMAIL / HACKOPS_PASSWORD (or set HACKOPS_TOKEN if two-step sign-in is enabled).",
      );
    }
    const res = await fetch(`${this.cfg.apiUrl}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: this.cfg.email, password: this.cfg.password }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => null)) as { token?: string; expiresAt?: string; message?: string; code?: string } | null;
    if (!res.ok || !data?.token) {
      this.loginFailed = true;
      const hint =
        data?.code === "two_step"
          ? " Two-step sign-in is enabled on this account; set HACKOPS_TOKEN to a session token instead."
          : "";
      throw new HackopsApiError(res.status, `${data?.message ?? "HackOps sign-in failed"}${hint}`, data);
    }
    this.sessionToken = data.token;
    this.expiresAt = data.expiresAt ? new Date(data.expiresAt).getTime() - 60_000 : Date.now() + 86_400_000;
    return data.token;
  }

  private async getToken(): Promise<string> {
    if (this.sessionToken && Date.now() < this.expiresAt) return this.sessionToken;
    if (this.cfg.token) return this.cfg.token;
    return this.login();
  }

  private async request<T>(path: string, init?: RequestInit, allowReauth = true): Promise<T> {
    const token = await this.getToken();
    let res: Response;
    try {
      res = await fetch(`${this.cfg.apiUrl}${path}`, {
        ...init,
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
          ...init?.headers,
        },
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      throw new Error(`Could not reach HackOps API at ${this.cfg.apiUrl}: ${err instanceof Error ? err.message : String(err)}`);
    }

    if (res.status === 401 && allowReauth && !this.cfg.token && this.cfg.email && this.cfg.password) {
      this.sessionToken = null;
      this.expiresAt = 0;
      return this.request<T>(path, init, false);
    }

    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = (body as { message?: string } | null)?.message ?? `HackOps API returned ${res.status}`;
      throw new HackopsApiError(res.status, msg, body);
    }
    return body as T;
  }

  createHackathon(input: HackathonInput): Promise<WorkspaceDto> {
    return this.request<WorkspaceDto>("/hackathons", { method: "POST", body: JSON.stringify(input) });
  }

  updateHackathon(id: string, patch: HackathonPatch): Promise<WorkspaceDto> {
    return this.request<WorkspaceDto>(`/hackathons/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });
  }

  getHackathon(id: string): Promise<WorkspaceDto> {
    return this.request<WorkspaceDto>(`/hackathons/${encodeURIComponent(id)}`);
  }

  listHackathons(params: { q?: string; stage?: string; region?: string; open?: boolean } = {}): Promise<HackathonDto[]> {
    const qs = new URLSearchParams();
    if (params.q) qs.set("q", params.q);
    if (params.stage) qs.set("stage", params.stage);
    if (params.region) qs.set("region", params.region);
    if (params.open) qs.set("open", "1");
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request<HackathonDto[]>(`/hackathons${suffix}`);
  }
}
