const REQUIRED_FIELDS = ["topic", "difficulty", "question", "candidateAnswer"];

/**
 * Checks whether a value is a non-empty string after trimming whitespace.
 * @param {unknown} value
 * @returns {boolean}
 */
function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Validates and normalizes the request payload for POST /interview/evaluate.
 * Rejects missing, non-string, or whitespace-only required fields, as well as
 * an invalid optional referenceAnswer when present.
 *
 * @param {unknown} payload
 * @returns {{ ok: true, value: { topic: string, difficulty: string, question: string, candidateAnswer: string, referenceAnswer?: string } } | { ok: false, error: string }}
 */
export function validateEvaluationInput(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return {
      ok: false,
      error: "Request body must be a JSON object.",
    };
  }

  const errors = [];
  const normalized = {};

  for (const field of REQUIRED_FIELDS) {
    const rawValue = payload[field];
    if (rawValue === undefined) {
      errors.push(`Missing required field "${field}": must be a non-empty string.`);
      continue;
    }

    if (!isNonEmptyString(rawValue)) {
      errors.push(`Field "${field}" must be a non-empty string.`);
      continue;
    }

    normalized[field] = rawValue.trim();
  }

  if (payload.referenceAnswer !== undefined) {
    if (!isNonEmptyString(payload.referenceAnswer)) {
      errors.push('Optional field "referenceAnswer", when provided, must be a non-empty string.');
    } else {
      normalized.referenceAnswer = payload.referenceAnswer.trim();
    }
  }

  if (errors.length > 0) {
    return {
      ok: false,
      error: errors.join(" "),
    };
  }

  return {
    ok: true,
    value: normalized,
  };
}
