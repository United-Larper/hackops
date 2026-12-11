import type {
  AgentTaskDto,
  BriefingDto,
  HackathonDto,
  HackathonInput,
  HackathonPatch,
  MemberDto,
  StageInput,
  TaskDto,
  TaskInput,
  TaskPatch,
  TeamAssignmentsInput,
  WorkspaceDto,
} from "@hackops/shared";

/**
 * Who the client calls and as whom. `token` is the member's own: the agent's OAuth access token when the API serves
 * /mcp, or HACKOPS_TOKEN for local stdio. No password ever reaches this package.
 */
export type HackopsClientConfig = { apiUrl: string; webUrl: string; token?: string };

export class HackopsApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly body?: unknown,
  ) {
    super(message);
  }
}

/** Local stdio only: a member's session token from the environment, for development against a local API. */
export function configFromEnv(env: NodeJS.ProcessEnv = process.env): HackopsClientConfig {
  return {
    apiUrl: (env.HACKOPS_API_URL || "http://127.0.0.1:4000").replace(/\/+$/, ""),
    webUrl: (env.HACKOPS_WEB_URL || "http://localhost:3200").replace(/\/+$/, ""),
    token: env.HACKOPS_TOKEN?.trim() || undefined,
  };
}

const enc = encodeURIComponent;

/** HTTP client for the HackOps API, as one member. Thin: every rule lives in the API. */
export class HackopsClient {
  constructor(private readonly cfg: HackopsClientConfig = configFromEnv()) {}

  workspaceUrl(id: string) {
    return `${this.cfg.webUrl}/h/${id}`;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    if (!this.cfg.token) throw new Error("Not signed in to HackOps. Connect this agent to HackOps (it opens a browser to sign in).");
    let res: Response;
    try {
      res = await fetch(`${this.cfg.apiUrl}${path}`, {
        ...init,
        headers: { "content-type": "application/json", authorization: `Bearer ${this.cfg.token}`, ...init?.headers },
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      throw new Error(`Could not reach HackOps API at ${this.cfg.apiUrl}: ${err instanceof Error ? err.message : String(err)}`);
    }
    const body = res.status === 204 ? undefined : await res.json().catch(() => null);
    if (!res.ok) {
      const msg = (body as { message?: string | string[] } | null)?.message ?? `HackOps API returned ${res.status}`;
      throw new HackopsApiError(res.status, Array.isArray(msg) ? msg.join("; ") : msg, body);
    }
    return body as T;
  }

  private send<T>(method: string, path: string, body?: unknown) {
    return this.request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  }

  // Hackathon intake (inspect, add, update, list).
  createHackathon = (input: HackathonInput) => this.send<WorkspaceDto>("POST", "/hackathons", input);
  updateHackathon = (id: string, patch: HackathonPatch) => this.send<WorkspaceDto>("PATCH", `/hackathons/${enc(id)}`, patch);
  getHackathon = (id: string) => this.request<WorkspaceDto>(`/hackathons/${enc(id)}`);

  listHackathons(params: { q?: string; stage?: string; region?: string; open?: boolean } = {}): Promise<HackathonDto[]> {
    const qs = new URLSearchParams();
    if (params.q) qs.set("q", params.q);
    if (params.stage) qs.set("stage", params.stage);
    if (params.region) qs.set("region", params.region);
    if (params.open) qs.set("open", "1");
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request<HackathonDto[]>(`/hackathons${suffix}`);
  }

  // Working on a hackathon (phase 16).
  briefing = (repo?: string) => this.request<BriefingDto>(`/me/briefing${repo ? `?repo=${enc(repo)}` : ""}`);
  nextTasks = (repo?: string) => this.request<AgentTaskDto[]>(`/me/next-tasks${repo ? `?repo=${enc(repo)}` : ""}`);
  claimTask = (hackathonId: string, taskId: string) => this.send<AgentTaskDto>("POST", `/hackathons/${enc(hackathonId)}/tasks/${enc(taskId)}/claim`);
  addTask = (hackathonId: string, input: TaskInput) => this.send<TaskDto>("POST", `/hackathons/${enc(hackathonId)}/tasks`, input);
  updateTask = (hackathonId: string, taskId: string, patch: TaskPatch) =>
    this.send<TaskDto>("PATCH", `/hackathons/${enc(hackathonId)}/tasks/${enc(taskId)}`, patch);
  postNote = (hackathonId: string, text: string) => this.send<WorkspaceDto>("POST", `/hackathons/${enc(hackathonId)}/notes`, { text });
  setTeam = (hackathonId: string, team: TeamAssignmentsInput) => this.send<WorkspaceDto>("PUT", `/hackathons/${enc(hackathonId)}/team`, team);
  moveStage = (hackathonId: string, input: StageInput) => this.send<WorkspaceDto>("POST", `/hackathons/${enc(hackathonId)}/stage`, input);
  listMembers = () => this.request<MemberDto[]>("/members");
}
