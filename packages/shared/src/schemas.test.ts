import { describe, expect, it } from "vitest";
import { HackathonPatch, MemberPatch, ProjectPatch, TaskPatch, repoKey } from "./schemas";

// A PATCH must only carry the fields sent; a filled-in default would overwrite stored data.
describe("patch schemas", () => {
  it("don't fill in defaults for fields that weren't sent", () => {
    expect(HackathonPatch.parse({ decisionNote: "Go" })).toEqual({ decisionNote: "Go" });
    expect(TaskPatch.parse({ title: "Deck" })).toEqual({ title: "Deck" });
    expect(ProjectPatch.parse({ name: "LearnLah" })).toEqual({ name: "LearnLah" });
    expect(MemberPatch.parse({ name: "Aina" })).toEqual({ name: "Aina" });
  });

  it("still validate the fields that were sent", () => {
    expect(TaskPatch.safeParse({ status: "nope" }).success).toBe(false);
    expect(HackathonPatch.parse({ categories: ["ai-ml"] })).toEqual({ categories: ["ai-ml"] });
  });
});

describe("repoKey", () => {
  it("reads https and SSH remotes the same way, and rejects anything else", () => {
    for (const r of ["https://github.com/Team/App", "https://github.com/team/app.git", "git@github.com:team/app.git", "ssh://git@github.com/team/app", "https://github.com/team/app/"]) {
      expect(repoKey(r)).toBe("github.com/team/app");
    }
    expect(repoKey("not a repo")).toBeNull();
    expect(repoKey("https://github.com/team")).toBeNull();
  });
});
