/**
 * Official e-commerce customer support policies enforced across all replies.
 */
export const STORE_POLICIES = Object.freeze([
  Object.freeze({
    topic: 'returns',
    rule: 'Returns are accepted within 7 days of delivery.',
  }),
  Object.freeze({
    topic: 'refunds',
    rule: 'Refunds take 5 to 7 business days after approval.',
  }),
  Object.freeze({
    topic: 'damaged_items',
    rule: 'Damaged products are eligible for replacement after verification.',
  }),
  Object.freeze({
    topic: 'cancellations',
    rule: 'Orders may be cancelled only before shipment.',
  }),
]);

/**
 * Supported reply tones paired with stylistic guidance for draft generation.
 */
export const TONE_STYLE_GUIDE = Object.freeze({
  professional:
    'Courteous, clear, composed, and business-appropriate while remaining helpful.',
  friendly:
    'Warm, approachable, and encouraging while staying clear and accurate.',
  apologetic:
    'Sincere, empathetic, and reassuring about the inconvenience while adhering strictly to policy.',
});

/**
 * Canonical list of accepted tone identifiers.
 */
export const SUPPORTED_TONES = Object.freeze(Object.keys(TONE_STYLE_GUIDE));
