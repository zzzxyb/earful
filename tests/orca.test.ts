import { describe, expect, test } from "bun:test";
import { extractOrcaUtterance, parseOrcaAgentList, parseOrcaRead } from "../src/adapters/orca.ts";
import { OrcaWatcher, type OrcaClientLike } from "../src/integrations/orca-watch.ts";
import type { OrcaAgent, OrcaReadResult } from "../src/adapters/orca.ts";

const listFixture = JSON.stringify({
  id: "req-1",
  ok: true,
  result: {
    agents: [
      {
        orcaSessionId: "sess-a",
        kind: "chat",
        agent: "claude",
        state: "done",
        mainAgentState: "done",
        state_extra: true,
        workspace: "My Workspace",
        repo: "Home",
        hostId: "local",
        paneKey: "k",
        title: "问题",
        lastAssistantMessage: "回答",
        updatedAt: 1798275397141,
      },
      {
        orcaSessionId: "sess-b",
        kind: "chat",
        agent: "codex",
        state: "working",
        mainAgentState: "working",
        updatedAt: 1798275397200,
      },
      { kind: "chat", agent: "claude" },
    ],
  },
});

const readFixture = JSON.stringify({
  id: "req-2",
  ok: true,
  result: {
    orcaSessionId: "sess-a",
    kind: "chat",
    agent: "claude",
    source: "chat",
    state: "done",
    entries: [
      { kind: "message", role: "assistant", text: "上一轮回答" },
      { kind: "message", role: "user", text: "新问题" },
      { kind: "tool", name: "WebFetch", state: "completed" },
      { kind: "message", role: "assistant", text: "最终回答" },
      { kind: "tool", name: "WebSearch", state: "completed" },
    ],
    limited: true,
  },
});

describe("parseOrcaAgentList", () => {
  test("parses agents and skips entries without an id", () => {
    const agents = parseOrcaAgentList(listFixture);
    expect(agents.length).toBe(2);
    expect(agents[0]!.orcaSessionId).toBe("sess-a");
    expect(agents[1]!.state).toBe("working");
  });

  test("returns [] for garbage", () => {
    expect(parseOrcaAgentList("not json")).toEqual([]);
    expect(parseOrcaAgentList(JSON.stringify({ ok: false }))).toEqual([]);
  });
});

describe("parseOrcaRead + extractOrcaUtterance", () => {
  test("extracts the last assistant message and preceding user message", () => {
    const read = parseOrcaRead(readFixture);
    expect(read).not.toBeNull();
    const u = extractOrcaUtterance(read!, { orcaSessionId: "sess-a" });
    expect(u).toEqual({ question: "新问题", answer: "最终回答", source: "orca", sessionId: "sess-a" });
  });

  test("works without a preceding user message", () => {
    const read: OrcaReadResult = { entries: [{ kind: "message", role: "assistant", text: "只有回答" }] };
    expect(extractOrcaUtterance(read, { orcaSessionId: "x" })).toEqual({
      question: undefined,
      answer: "只有回答",
      source: "orca",
      sessionId: "x",
    });
  });

  test("returns null when there is no assistant text", () => {
    const read: OrcaReadResult = { entries: [{ kind: "tool", name: "Read" }, { kind: "message", role: "user", text: "q" }] };
    expect(extractOrcaUtterance(read, { orcaSessionId: "x" })).toBeNull();
  });
});

describe("OrcaWatcher", () => {
  function fakeClient() {
    let agents: OrcaAgent[] = [];
    let reads = 0;
    let failRead = false;
    const client: OrcaClientLike = {
      async listAgents() {
        return agents.map((a) => ({ ...a }));
      },
      async readSession() {
        reads++;
        if (failRead) throw new Error("boom");
        const read = parseOrcaRead(readFixture);
        return read;
      },
    };
    return {
      client,
      setAgents(next: OrcaAgent[]) {
        agents = next;
      },
      setFailRead(v: boolean) {
        failRead = v;
      },
      get reads() {
        return reads;
      },
    };
  }

  test("baselines existing sessions, then speaks a new completion once", async () => {
    const fake = fakeClient();
    const spoken: Array<{ answer: string; question?: string }> = [];
    fake.setAgents([{ orcaSessionId: "sess-a", state: "done", updatedAt: 100 }]);
    const watcher = new OrcaWatcher({
      client: fake.client,
      pollMs: 60_000,
      onUtterance: (u) => {
        spoken.push({ answer: u.answer, question: u.question });
      },
    });

    await watcher.poll(); // baseline: already done, must not speak
    expect(spoken.length).toBe(0);
    expect(fake.reads).toBe(0);

    await watcher.poll(); // unchanged
    expect(spoken.length).toBe(0);

    fake.setAgents([{ orcaSessionId: "sess-a", state: "working", updatedAt: 200 }]);
    await watcher.poll();
    expect(spoken.length).toBe(0);

    fake.setAgents([{ orcaSessionId: "sess-a", state: "done", updatedAt: 300 }]);
    await watcher.poll();
    expect(spoken).toEqual([{ answer: "最终回答", question: "新问题" }]);

    await watcher.poll(); // unchanged done, no duplicate
    expect(spoken.length).toBe(1);
    expect(fake.reads).toBe(1);
  });

  test("retries a completion if reading the session fails", async () => {
    const fake = fakeClient();
    const spoken: string[] = [];
    fake.setAgents([{ orcaSessionId: "sess-a", state: "working", updatedAt: 1 }]);
    const watcher = new OrcaWatcher({
      client: fake.client,
      pollMs: 60_000,
      onUtterance: (u) => {
        spoken.push(u.answer);
      },
    });
    await watcher.poll();
    fake.setAgents([{ orcaSessionId: "sess-a", state: "done", updatedAt: 2 }]);
    fake.setFailRead(true);
    await watcher.poll();
    expect(spoken.length).toBe(0);
    fake.setFailRead(false);
    await watcher.poll();
    expect(spoken).toEqual(["最终回答"]);
  });

  test("survives listAgents errors", async () => {
    const client: OrcaClientLike = {
      async listAgents() {
        throw new Error("orca missing");
      },
      async readSession() {
        return null;
      },
    };
    const watcher = new OrcaWatcher({ client, pollMs: 60_000, onUtterance: () => {} });
    await watcher.poll();
  });
});
