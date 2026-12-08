/**
 * Fictional university policy catalog used as the single source of truth
 * for deterministic helpdesk lookups.
 */
export const universityInformation = Object.freeze([
  Object.freeze({
    topic: "attendance",
    information: "Students must maintain a minimum attendance of 75%.",
  }),
  Object.freeze({
    topic: "examination",
    information: "End-term examinations begin on December 15.",
  }),
  Object.freeze({
    topic: "fees",
    information: "The semester fee payment deadline is December 5.",
  }),
  Object.freeze({
    topic: "library",
    information: "The library is open from 8 AM to 10 PM.",
  }),
  Object.freeze({
    topic: "assignments",
    information: "Late submissions carry a penalty of 10% per day.",
  }),
  Object.freeze({
    topic: "scholarship",
    information: "Students with a CGPA above 9 are eligible to apply for a merit scholarship.",
  }),
]);
