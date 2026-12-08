import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";

import { universityInformation } from "../src/data/universityCatalog.js";
import { getAvailableTopics, lookupUniversityInformation } from "../src/domain/policyLookup.js";
import { universityInfoTool } from "../src/tools/universityInfoTool.js";
import {
  buildSystemPrompt,
  createHelpdeskAgent,
  extractAgentResponseText,
  summarizeToolTrace,
} from "../src/ai/helpdeskAgent.js";
import { createServer } from "../src/http/createServer.js";

async function withTestServer(askHelpdesk, run) {
  const app = createServer({ askHelpdesk });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    await run(baseUrl);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

describe("lookupUniversityInformation", () => {
  it("returns exact policy matches for every catalog topic", () => {
    for (const entry of universityInformation) {
      const result = lookupUniversityInformation(entry.topic);
      assert.deepEqual(result, {
        found: true,
        topic: entry.topic,
        information: entry.information,
      });
    }
  });

  it("normalizes casing and surrounding/internal whitespace", () => {
    const libraryResult = lookupUniversityInformation("   LiBrArY   ");
    assert.deepEqual(libraryResult, {
      found: true,
      topic: "library",
      information: "The library is open from 8 AM to 10 PM.",
    });

    const feesResult = lookupUniversityInformation("  FEES ");
    assert.deepEqual(feesResult, {
      found: true,
      topic: "fees",
      information: "The semester fee payment deadline is December 5.",
    });
  });

  it("resolves common safe singular/plural topic variations", () => {
    const cases = [
      ["exams", "examination"],
      ["  Exam  ", "examination"],
      ["examinations", "examination"],
      ["fee", "fees"],
      ["assignment", "assignments"],
      ["scholarships", "scholarship"],
      ["libraries", "library"],
    ];

    for (const [input, expectedTopic] of cases) {
      const result = lookupUniversityInformation(input);
      assert.equal(result.found, true, `Expected "${input}" to resolve`);
      assert.equal(result.topic, expectedTopic);
    }
  });

  it("returns structured not-found result for unknown or empty topics", () => {
    const unknown = lookupUniversityInformation("wifi");
    assert.equal(unknown.found, false);
    assert.equal(unknown.requestedTopic, "wifi");
    assert.deepEqual(unknown.availableTopics, getAvailableTopics());
    assert.match(unknown.message, /wifi/i);

    const blank = lookupUniversityInformation("   ");
    assert.equal(blank.found, false);
    assert.equal(blank.requestedTopic, "");
    assert.deepEqual(blank.availableTopics, getAvailableTopics());
  });
});

describe("universityInfoTool", () => {
  it("exposes expected tool metadata", () => {
    assert.equal(universityInfoTool.name, "get_university_information");
    assert.equal(typeof universityInfoTool.description, "string");
    assert.ok(universityInfoTool.description.length > 0);
  });

  it("returns serialized JSON policy for valid topics and aliases", async () => {
    const raw = await universityInfoTool.invoke({ topic: "  exams  " });
    assert.equal(typeof raw, "string");

    const parsed = JSON.parse(raw);
    assert.deepEqual(parsed, {
      found: true,
      topic: "examination",
      information: "End-term examinations begin on December 15.",
    });
  });

  it("returns serialized not-found JSON for unknown topics", async () => {
    const raw = await universityInfoTool.invoke({ topic: "hostel wifi" });
    assert.equal(typeof raw, "string");

    const parsed = JSON.parse(raw);
    assert.equal(parsed.found, false);
    assert.equal(parsed.requestedTopic, "hostel wifi");
    assert.deepEqual(parsed.availableTopics, getAvailableTopics());
    assert.match(parsed.message, /hostel wifi/i);
  });

  it("rejects invalid argument types and whitespace-only topics via Zod validation", async () => {
    await assert.rejects(() => universityInfoTool.invoke({ topic: 123 }));
    await assert.rejects(() => universityInfoTool.invoke({ topic: "   " }));
    await assert.rejects(() => universityInfoTool.invoke({}));
  });
});

describe("helpdeskAgent", () => {
  it("builds a system prompt with topic names only and no hardcoded policy facts", () => {
    const prompt = buildSystemPrompt();

    for (const topic of getAvailableTopics()) {
      assert.ok(prompt.includes(topic), `Expected systemPrompt to list topic "${topic}"`);
    }

    const forbiddenFacts = ["75%", "December 15", "December 5", "8 AM", "10 PM", "10%", "above 9"];
    for (const fact of forbiddenFacts) {
      assert.equal(prompt.includes(fact), false, `systemPrompt must not hardcode "${fact}"`);
    }
  });

  it("extracts final AI text from string and structured content messages", () => {
    const simpleText = extractAgentResponseText({
      messages: [
        { role: "user", content: "Can I enter the library at 9 PM?" },
        { role: "assistant", content: "Yes, the library is open from 8 AM to 10 PM." },
      ],
    });
    assert.equal(simpleText, "Yes, the library is open from 8 AM to 10 PM.");

    const structuredText = extractAgentResponseText({
      messages: [
        { getType: () => "human", content: "When are exams?" },
        {
          getType: () => "ai",
          content: [
            { type: "thinking", text: "internal note" },
            { type: "text", text: "End-term examinations begin on December 15." },
          ],
        },
      ],
    });
    assert.equal(structuredText, "End-term examinations begin on December 15.");
  });

  it("never leaks raw tool messages when no final AI answer follows", () => {
    const leaked = extractAgentResponseText({
      messages: [
        { role: "user", content: "When are fees due?" },
        { role: "assistant", content: "", tool_calls: [{ name: "get_university_information", args: { topic: "fees" } }] },
        { role: "tool", name: "get_university_information", content: "{\"found\":true}" },
      ],
    });
    assert.equal(leaked, "");
    assert.equal(extractAgentResponseText({ messages: [] }), "");
    assert.equal(extractAgentResponseText(null), "");
  });

  it("summarizes multi-tool traces and returns extracted final response", async () => {
    const mockResult = {
      messages: [
        { role: "user", content: "When are exams and fees due?" },
        {
          role: "assistant",
          content: "",
          tool_calls: [
            { name: "get_university_information", args: { topic: "examination" } },
            { name: "get_university_information", args: { topic: "fees" } },
          ],
        },
        { role: "tool", name: "get_university_information", content: "{\"found\":true,\"topic\":\"examination\"}" },
        { role: "tool", name: "get_university_information", content: "{\"found\":true,\"topic\":\"fees\"}" },
        {
          role: "assistant",
          content: "The semester fee payment deadline is December 5, and end-term examinations begin on December 15.",
        },
      ],
    };

    const trace = summarizeToolTrace(mockResult);
    assert.equal(trace.toolCallsCount, 2);
    assert.equal(trace.toolResponsesCount, 2);

    let capturedPayload = null;
    const agent = createHelpdeskAgent({
      agentRunner: {
        async invoke(payload) {
          capturedPayload = payload;
          return mockResult;
        },
      },
    });

    const answer = await agent.ask("When are exams and fees due?");
    assert.deepEqual(capturedPayload, {
      messages: [{ role: "user", content: "When are exams and fees due?" }],
    });
    assert.equal(
      answer,
      "The semester fee payment deadline is December 5, and end-term examinations begin on December 15.",
    );
  });

  it("requires GEMINI_API_KEY when no custom agentRunner is injected", () => {
    assert.throws(() => createHelpdeskAgent({ apiKey: "" }), /GEMINI_API_KEY/);
  });
});

describe("HTTP server", () => {
  it("responds 200 on GET /health", async () => {
    await withTestServer(async () => "ok", async (baseUrl) => {
      const res = await fetch(`${baseUrl}/health`);
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.status, "ok");
    });
  });

  it("returns 200 with trimmed AI response on valid POST /helpdesk/chat", async () => {
    let receivedPrompt = null;

    await withTestServer(
      async (prompt) => {
        receivedPrompt = prompt;
        return "The library is open from 8 AM to 10 PM, so you can enter at 9 PM.";
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/helpdesk/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: "  Can I enter the library at 9 PM?  " }),
        });

        assert.equal(res.status, 200);
        const body = await res.json();
        assert.deepEqual(body, {
          response: "The library is open from 8 AM to 10 PM, so you can enter at 9 PM.",
        });
        assert.equal(receivedPrompt, "Can I enter the library at 9 PM?");
      },
    );
  });

  it("returns 400 on invalid inputs and malformed JSON without invoking the agent", async () => {
    let agentCallCount = 0;

    await withTestServer(
      async () => {
        agentCallCount += 1;
        return "Should not run";
      },
      async (baseUrl) => {
        const invalidPayloads = [
          JSON.stringify({ prompt: "" }),
          JSON.stringify({ prompt: "   " }),
          JSON.stringify({ prompt: 42 }),
          JSON.stringify({}),
          JSON.stringify(["not-an-object"]),
          '{"prompt":',
        ];

        for (const payload of invalidPayloads) {
          const res = await fetch(`${baseUrl}/helpdesk/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: payload,
          });
          assert.equal(res.status, 400, `Expected 400 for payload: ${payload}`);
          const body = await res.json();
          assert.equal(typeof body.error, "string");
          assert.ok(body.error.length > 0);
        }

        assert.equal(agentCallCount, 0);
      },
    );
  });

  it("returns 502 with a generic error when agent throws or returns empty text", async () => {
    await withTestServer(
      async () => {
        throw new Error("Upstream Gemini 503 key=secret");
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/helpdesk/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: "When must I pay fees?" }),
        });

        assert.equal(res.status, 502);
        const body = await res.json();
        assert.deepEqual(body, { error: "AI service failed" });
      },
    );

    await withTestServer(
      async () => "   ",
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/helpdesk/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: "When must I pay fees?" }),
        });

        assert.equal(res.status, 502);
        const body = await res.json();
        assert.deepEqual(body, { error: "AI service failed" });
      },
    );
  });
});
