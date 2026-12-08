import { universityInformation } from "../data/universityCatalog.js";

const TOPIC_ALIASES = Object.freeze({
  attendance: "attendance",
  examination: "examination",
  examinations: "examination",
  exam: "examination",
  exams: "examination",
  fees: "fees",
  fee: "fees",
  library: "library",
  libraries: "library",
  assignments: "assignments",
  assignment: "assignments",
  scholarship: "scholarship",
  scholarships: "scholarship",
});

/**
 * Normalize an incoming topic query by trimming outer whitespace,
 * collapsing internal whitespace runs, and lowercasing.
 */
function normalizeTopic(topic) {
  if (typeof topic !== "string") {
    return "";
  }
  return topic.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Return the list of canonical topic names from the catalog.
 */
export function getAvailableTopics(catalog = universityInformation) {
  return catalog.map((entry) => entry.topic);
}

/**
 * Deterministically look up a university policy topic in the catalog.
 * Handles case normalization, whitespace collapsing, and safe singular/plural variations.
 */
export function lookupUniversityInformation(topic, catalog = universityInformation) {
  const rawTrimmed = typeof topic === "string" ? topic.trim() : "";
  const normalized = normalizeTopic(topic);
  const availableTopics = getAvailableTopics(catalog);

  if (!normalized) {
    return {
      found: false,
      requestedTopic: rawTrimmed,
      availableTopics,
      message: `No university policy found for an empty topic. Available topics: ${availableTopics.join(", ")}.`,
    };
  }

  const canonicalTopic = TOPIC_ALIASES[normalized] ?? normalized;
  const match = catalog.find((entry) => entry.topic.toLowerCase() === canonicalTopic);

  if (!match) {
    return {
      found: false,
      requestedTopic: rawTrimmed,
      availableTopics,
      message: `No university policy found for topic "${rawTrimmed}". Available topics: ${availableTopics.join(", ")}.`,
    };
  }

  return {
    found: true,
    topic: match.topic,
    information: match.information,
  };
}
