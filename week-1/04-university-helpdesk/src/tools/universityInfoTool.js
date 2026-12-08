import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { getAvailableTopics, lookupUniversityInformation } from "../domain/policyLookup.js";

const availableTopics = getAvailableTopics();

export const universityInfoSchema = z.object({
  topic: z
    .string()
    .trim()
    .min(1, "A non-empty topic string is required")
    .describe(
      `The university policy topic to retrieve. Available topics: ${availableTopics.join(", ")}.`,
    ),
});

/**
 * LangChain custom tool wrapping deterministic university policy lookup.
 */
export const universityInfoTool = tool(
  async ({ topic }) => {
    const result = lookupUniversityInformation(topic);

    console.info("[tool:get_university_information]", {
      requestedTopic: topic,
      found: result.found,
      matchedTopic: result.found ? result.topic : null,
    });

    return JSON.stringify(result);
  },
  {
    name: "get_university_information",
    description: `Retrieve official internal university policy information for a given topic. Available topics: ${availableTopics.join(", ")}. Returns a JSON object indicating whether a policy was found and the exact policy details or available topics.`,
    schema: universityInfoSchema,
  },
);
