import { SUPPORTED_TONES, TONE_STYLE_GUIDE } from './storePolicies.js';

function requireNonBlankText(payload, fieldName) {
  if (!Object.hasOwn(payload, fieldName)) {
    return { ok: false, error: `Missing required field "${fieldName}".` };
  }

  const rawValue = payload[fieldName];
  if (typeof rawValue !== 'string') {
    return { ok: false, error: `Field "${fieldName}" must be a string.` };
  }

  const trimmed = rawValue.trim();
  if (!trimmed) {
    return { ok: false, error: `Field "${fieldName}" must not be blank.` };
  }

  return { ok: true, value: trimmed };
}

/**
 * Validates and normalizes the incoming POST /support/reply JSON body.
 * Rejects non-objects, missing/non-string/whitespace-only fields, and unsupported tones.
 */
export function parseSupportPayload(rawBody) {
  if (rawBody === null || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const nameCheck = requireNonBlankText(rawBody, 'customerName');
  if (!nameCheck.ok) {
    return nameCheck;
  }

  const complaintCheck = requireNonBlankText(rawBody, 'complaint');
  if (!complaintCheck.ok) {
    return complaintCheck;
  }

  const toneCheck = requireNonBlankText(rawBody, 'tone');
  if (!toneCheck.ok) {
    return toneCheck;
  }

  const normalizedTone = toneCheck.value.toLowerCase();
  if (!Object.hasOwn(TONE_STYLE_GUIDE, normalizedTone)) {
    return {
      ok: false,
      error: `Unsupported tone "${toneCheck.value}". Allowed tones: ${SUPPORTED_TONES.join(', ')}.`,
    };
  }

  return {
    ok: true,
    data: {
      customerName: nameCheck.value,
      complaint: complaintCheck.value,
      tone: normalizedTone,
    },
  };
}
