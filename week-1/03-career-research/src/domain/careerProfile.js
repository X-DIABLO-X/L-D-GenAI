export const DEFAULT_WEEKS_AVAILABLE = 4;
export const MIN_WEEKS_AVAILABLE = 1;
export const MAX_WEEKS_AVAILABLE = 52;

const REQUIRED_STRING_FIELDS = ["targetRole", "experienceLevel", "location"];

/**
 * Validates and normalizes an incoming POST /career/analyze request payload.
 * Returns { valid: true, profile } on success or { valid: false, error } on failure.
 */
export function validateCareerProfile(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {
      valid: false,
      error: "Request body must be a JSON object.",
    };
  }

  const normalizedStrings = {};
  for (const field of REQUIRED_STRING_FIELDS) {
    const rawValue = input[field];
    if (typeof rawValue !== "string" || rawValue.trim().length === 0) {
      return {
        valid: false,
        error: `${field} is required and must be a non-empty string.`,
      };
    }
    normalizedStrings[field] = rawValue.trim();
  }

  if (!Array.isArray(input.currentSkills)) {
    return {
      valid: false,
      error: "currentSkills is required and must be an array of non-empty strings.",
    };
  }

  // An empty array is explicitly allowed for beginner profiles.
  const normalizedSkills = [];
  for (const skill of input.currentSkills) {
    if (typeof skill !== "string" || skill.trim().length === 0) {
      return {
        valid: false,
        error: "currentSkills must contain only non-empty strings.",
      };
    }
    normalizedSkills.push(skill.trim());
  }

  let weeksAvailable = DEFAULT_WEEKS_AVAILABLE;
  if (input.weeksAvailable !== undefined) {
    const rawWeeks = input.weeksAvailable;
    if (
      typeof rawWeeks !== "number" ||
      !Number.isFinite(rawWeeks) ||
      !Number.isInteger(rawWeeks) ||
      rawWeeks < MIN_WEEKS_AVAILABLE ||
      rawWeeks > MAX_WEEKS_AVAILABLE
    ) {
      return {
        valid: false,
        error: `weeksAvailable must be an integer between ${MIN_WEEKS_AVAILABLE} and ${MAX_WEEKS_AVAILABLE}.`,
      };
    }
    weeksAvailable = rawWeeks;
  }

  return {
    valid: true,
    profile: {
      targetRole: normalizedStrings.targetRole,
      currentSkills: normalizedSkills,
      experienceLevel: normalizedStrings.experienceLevel,
      location: normalizedStrings.location,
      weeksAvailable,
    },
  };
}
