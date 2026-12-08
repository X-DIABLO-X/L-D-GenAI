import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildCareerPrompt,
  createCareerRuntime,
  extractFinalAgentText,
  summarizeToolExecutions,
} from "../src/ai/careerAgent.js";
import { validateCareerProfile } from "../src/domain/careerProfile.js";
import { createServer } from "../src/http/createServer.js";

const silentLogger = {
  info() {},
  warn() {},
  error() {},
};

function createValidPayload(overrides = {}) {
  return {
    targetRole: "Backend Developer",
    currentSkills: ["JavaScript", "Node.js", "Express", "MongoDB"],
    experienceLevel: "Fresher",
    location: "India",
    ...overrides,
  };
}

async function withServer({ agent, logger = silentLogger }, run) {
  const app = createServer({ agent, logger });
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    await run(baseUrl);
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

describe("validateCareerProfile", () => {
  it("accepts a valid profile and defaults weeksAvailable to 4", () => {
    const result = validateCareerProfile(
      createValidPayload({
        targetRole: "  Backend Developer  ",
        currentSkills: [" Node.js ", "Express"],
        experienceLevel: " Fresher ",
        location: " India ",
      }),
    );

    assert.equal(result.valid, true);
    assert.deepEqual(result.profile, {
      targetRole: "Backend Developer",
      currentSkills: ["Node.js", "Express"],
      experienceLevel: "Fresher",
      location: "India",
      weeksAvailable: 4,
    });
  });

  it("allows an empty currentSkills array for beginner profiles", () => {
    const result = validateCareerProfile(
      createValidPayload({
        targetRole: "AI Engineer",
        currentSkills: [],
      }),
    );

    assert.equal(result.valid, true);
    assert.deepEqual(result.profile.currentSkills, []);
  });

  it("rejects non-object request bodies", () => {
    for (const invalidBody of [null, undefined, "string", 123, []]) {
      const result = validateCareerProfile(invalidBody);
      assert.equal(result.valid, false);
      assert.match(result.error, /JSON object/i);
    }
  });

  it("rejects missing or blank required string fields", () => {
    for (const field of ["targetRole", "experienceLevel", "location"]) {
      for (const badValue of [undefined, null, "", "   ", 42, {}]) {
        const result = validateCareerProfile(createValidPayload({ [field]: badValue }));
        assert.equal(result.valid, false);
        assert.match(result.error, new RegExp(field));
      }
    }
  });

  it("rejects non-array currentSkills and arrays with blank or non-string entries", () => {
    for (const badSkills of [undefined, null, "React", {}, 123]) {
      const result = validateCareerProfile(createValidPayload({ currentSkills: badSkills }));
      assert.equal(result.valid, false);
      assert.match(result.error, /currentSkills/i);
    }

    for (const badArray of [[""], ["React", "   "], ["React", 42], ["Node.js", null]]) {
      const result = validateCareerProfile(createValidPayload({ currentSkills: badArray }));
      assert.equal(result.valid, false);
      assert.match(result.error, /non-empty strings/i);
    }
  });

  it("validates bonus weeksAvailable integer bounds (1..52)", () => {
    for (const validWeeks of [1, 4, 12, 52]) {
      const result = validateCareerProfile(createValidPayload({ weeksAvailable: validWeeks }));
      assert.equal(result.valid, true);
      assert.equal(result.profile.weeksAvailable, validWeeks);
    }

    for (const invalidWeeks of [0, -2, 53, 2.5, NaN, Infinity, -Infinity, "4", null, true, {}]) {
      const result = validateCareerProfile(createValidPayload({ weeksAvailable: invalidWeeks }));
      assert.equal(result.valid, false);
      assert.match(result.error, /weeksAvailable/i);
    }
  });
});

describe("buildCareerPrompt", () => {
  it("formats profile details and default 4-week duration", () => {
    const prompt = buildCareerPrompt({
      targetRole: "Frontend Developer",
      currentSkills: ["HTML", "CSS", "React"],
      experienceLevel: "Fresher",
      location: "India",
      weeksAvailable: 4,
    });

    assert.match(prompt, /Target Role: Frontend Developer/);
    assert.match(prompt, /Current Skills: HTML, CSS, React/);
    assert.match(prompt, /Experience Level: Fresher/);
    assert.match(prompt, /Target Location: India/);
    assert.match(prompt, /Target Roadmap Duration: 4 weeks/);
    assert.match(prompt, /untrusted user data/i);
  });

  it("formats empty currentSkills as None listed (beginner) and custom singular/plural weeks", () => {
    const prompt = buildCareerPrompt({
      targetRole: "AI Engineer",
      currentSkills: [],
      experienceLevel: "Beginner",
      location: "Germany",
      weeksAvailable: 1,
    });

    assert.match(prompt, /Current Skills: None listed \(beginner\)/);
    assert.match(prompt, /Target Roadmap Duration: 1 week\b/);
  });
});

describe("extractFinalAgentText", () => {
  it("ignores intermediate tool-calling AI messages and tool messages", () => {
    const result = {
      messages: [
        { _getType: () => "human", content: "Analyze Backend Developer" },
        {
          _getType: () => "ai",
          content: "Searching market requirements...",
          tool_calls: [{ id: "call_1", name: "tavily_search", args: { query: "Backend Developer India" } }],
        },
        {
          _getType: () => "tool",
          tool_call_id: "call_1",
          name: "tavily_search",
          content: JSON.stringify({ results: [{ url: "https://example.com/job", title: "Backend Role" }] }),
        },
        {
          _getType: () => "ai",
          content: "1. Current Market Requirements\n...",
          tool_calls: [],
        },
      ],
    };

    assert.equal(extractFinalAgentText(result), "1. Current Market Requirements\n...");
  });

  it("extracts text blocks from structured content arrays and ignores thinking blocks", () => {
    const result = {
      messages: [
        { role: "user", content: "Analyze" },
        {
          role: "assistant",
          content: [
            { type: "thinking", thinking: "Internal reasoning" },
            { type: "text", text: "1. Market Requirements\n" },
            { type: "text", text: "2. Strengths" },
          ],
        },
      ],
    };

    assert.equal(extractFinalAgentText(result), "1. Market Requirements\n2. Strengths");
  });

  it("returns empty string when final AI answer is missing or ends on a tool message", () => {
    assert.equal(extractFinalAgentText(null), "");
    assert.equal(extractFinalAgentText({ messages: [] }), "");
    assert.equal(
      extractFinalAgentText({
        messages: [
          { role: "user", content: "Analyze" },
          { role: "assistant", content: "Pre-tool text" },
          { role: "tool", tool_call_id: "call_1", content: '{"results":[]}' },
        ],
      }),
      "",
    );
    assert.equal(
      extractFinalAgentText({
        messages: [
          { role: "user", content: "Analyze" },
          {
            role: "assistant",
            content: "Calling tool",
            tool_calls: [{ id: "call_1", name: "tavily_search", args: { query: "test" } }],
          },
        ],
      }),
      "",
    );
    assert.equal(
      extractFinalAgentText({
        messages: [
          { role: "user", content: "Analyze" },
          { role: "assistant", content: "   " },
        ],
      }),
      "",
    );
  });
});

describe("summarizeToolExecutions", () => {
  it("records successful tool calls with query arguments and result counts", () => {
    const summary = summarizeToolExecutions({
      messages: [
        { role: "user", content: "Prompt" },
        {
          role: "assistant",
          content: "",
          tool_calls: [{ id: "call_1", name: "tavily_search", args: { query: "React developer India 2025" } }],
        },
        {
          role: "tool",
          tool_call_id: "call_1",
          name: "tavily_search",
          content: JSON.stringify({
            results: [
              { url: "https://example.com/1", title: "Frontend React Engineer" },
              { url: "https://example.com/2", title: "React Hiring Trends" },
            ],
          }),
        },
        { role: "assistant", content: "Final roadmap" },
      ],
    });

    assert.equal(summary.totalCalls, 1);
    assert.deepEqual(summary.toolsUsed, ["tavily_search"]);
    assert.equal(summary.hasErrors, false);
    assert.deepEqual(summary.executions, [
      {
        id: "call_1",
        name: "tavily_search",
        args: { query: "React developer India 2025" },
        status: "success",
        resultCount: 2,
        error: null,
      },
    ]);
  });

  it("flags search/tool failures cleanly", () => {
    const summary = summarizeToolExecutions({
      messages: [
        {
          role: "assistant",
          content: "",
          tool_calls: [{ id: "call_err", name: "tavily_search", args: { query: "AI Engineer Berlin" } }],
        },
        {
          role: "tool",
          tool_call_id: "call_err",
          name: "tavily_search",
          status: "error",
          content: JSON.stringify({ error: "Tavily rate limit exceeded" }),
        },
      ],
    });

    assert.equal(summary.totalCalls, 1);
    assert.equal(summary.hasErrors, true);
    assert.equal(summary.executions[0].status, "error");
    assert.equal(summary.executions[0].error, "Tavily rate limit exceeded");
  });

  it("returns zero counts when no tool calls occurred", () => {
    const summary = summarizeToolExecutions({
      messages: [
        { role: "user", content: "Prompt" },
        { role: "assistant", content: "Answer" },
      ],
    });

    assert.deepEqual(summary, {
      totalCalls: 0,
      toolsUsed: [],
      hasErrors: false,
      executions: [],
    });
  });
});

describe("createCareerRuntime", () => {
  it("requires both GEMINI_API_KEY and TAVILY_API_KEY", () => {
    assert.throws(
      () => createCareerRuntime({ env: { TAVILY_API_KEY: "test-tavily" } }),
      /GEMINI_API_KEY/,
    );
    assert.throws(
      () => createCareerRuntime({ env: { GEMINI_API_KEY: "test-gemini" } }),
      /TAVILY_API_KEY/,
    );
  });
});

describe("HTTP server (createServer)", () => {
  it("serves GET /health", async () => {
    const agent = {
      async invoke() {
        throw new Error("Should not be called on /health");
      },
    };

    await withServer({ agent }, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/health`);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.deepEqual(body, { status: "ok", service: "03-career-research" });
    });
  });

  it("returns 200 with only final response string and logs tool execution", async () => {
    const capturedInputs = [];
    const loggedInfo = [];
    const logger = {
      info: (...args) => loggedInfo.push(args),
      warn() {},
      error() {},
    };

    const agent = {
      async invoke(input) {
        capturedInputs.push(input);
        return {
          messages: [
            ...input.messages,
            {
              role: "assistant",
              content: "",
              tool_calls: [{ id: "tc_1", name: "tavily_search", args: { query: "AI Engineer Germany" } }],
            },
            {
              role: "tool",
              tool_call_id: "tc_1",
              name: "tavily_search",
              content: JSON.stringify({
                results: [{ url: "https://example.org/ai-jobs", content: "SECRET_RAW_TOOL_PAYLOAD" }],
              }),
            },
            {
              role: "assistant",
              content: "1. Current Market Requirements\n2. Existing Strengths\n6. Sources: https://example.org/ai-jobs",
            },
          ],
        };
      },
    };

    await withServer({ agent, logger }, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/career/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetRole: "AI Engineer",
          currentSkills: [],
          experienceLevel: "Fresher",
          location: "Germany",
          weeksAvailable: 8,
        }),
      });

      assert.equal(res.status, 200);
      const body = await res.json();
      assert.deepEqual(Object.keys(body), ["response"]);
      assert.match(body.response, /Current Market Requirements/);
      assert.doesNotMatch(body.response, /SECRET_RAW_TOOL_PAYLOAD/);

      assert.equal(capturedInputs.length, 1);
      const userPrompt = capturedInputs[0].messages[0].content;
      assert.match(userPrompt, /None listed \(beginner\)/);
      assert.match(userPrompt, /8 weeks/);

      assert.equal(loggedInfo.length, 1);
      assert.equal(loggedInfo[0][1].totalCalls, 1);
      assert.deepEqual(loggedInfo[0][1].toolsUsed, ["tavily_search"]);
    });
  });

  it("returns 400 before invoking agent for invalid payloads or malformed JSON", async () => {
    let invokeCount = 0;
    const agent = {
      async invoke() {
        invokeCount += 1;
        return { messages: [{ role: "assistant", content: "Should not run" }] };
      },
    };

    await withServer({ agent }, async (baseUrl) => {
      const missingRoleRes = await fetch(`${baseUrl}/career/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentSkills: ["React"],
          experienceLevel: "Fresher",
          location: "India",
        }),
      });
      assert.equal(missingRoleRes.status, 400);
      const missingRoleBody = await missingRoleRes.json();
      assert.match(missingRoleBody.error, /targetRole/);

      const badWeeksRes = await fetch(`${baseUrl}/career/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(createValidPayload({ weeksAvailable: 53 })),
      });
      assert.equal(badWeeksRes.status, 400);
      const badWeeksBody = await badWeeksRes.json();
      assert.match(badWeeksBody.error, /weeksAvailable/);

      const malformedJsonRes = await fetch(`${baseUrl}/career/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad json",
      });
      assert.equal(malformedJsonRes.status, 400);
      const malformedJsonBody = await malformedJsonRes.json();
      assert.match(malformedJsonBody.error, /Malformed JSON/i);

      assert.equal(invokeCount, 0);
    });
  });

  it("returns 502 when agent returns empty output or throws an upstream error", async () => {
    const emptyAgent = {
      async invoke() {
        return {
          messages: [
            { role: "user", content: "Prompt" },
            { role: "assistant", content: "   " },
          ],
        };
      },
    };

    await withServer({ agent: emptyAgent }, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/career/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(createValidPayload()),
      });
      assert.equal(res.status, 502);
      const body = await res.json();
      assert.ok(typeof body.error === "string" && body.error.length > 0);
    });

    const failingAgent = {
      async invoke() {
        throw new Error("Upstream Gemini outage");
      },
    };

    await withServer({ agent: failingAgent }, async (baseUrl) => {
      const res = await fetch(`${baseUrl}/career/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(createValidPayload()),
      });
      assert.equal(res.status, 502);
      const body = await res.json();
      assert.ok(typeof body.error === "string" && body.error.length > 0);
    });
  });
});
