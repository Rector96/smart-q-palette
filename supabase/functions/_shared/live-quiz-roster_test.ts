import { sanitizeLiveQuizRosterParticipant } from "./live-quiz-roster.ts";

Deno.test("live quiz roster omits participant identifiers and timestamps", () => {
  const participant = {
    id: "participant-id",
    user_id: "learner-id",
    display_name: "Learner",
    score: 8,
    is_connected: true,
    is_submitted: false,
    joined_at: "2026-01-01T00:00:00Z",
    submitted_at: null,
    left_at: null,
    private_report: { answers: ["A"] },
  };
  const rosterEntry = sanitizeLiveQuizRosterParticipant(participant, "viewer-id", "host-id");

  const actualKeys = Object.keys(rosterEntry).sort();
  const expectedKeys = [
    "display_name",
    "has_left",
    "is_connected",
    "is_host",
    "is_self",
    "is_submitted",
    "score",
  ].sort();
  if (JSON.stringify(actualKeys) !== JSON.stringify(expectedKeys)) {
    throw new Error(`Unexpected roster fields: ${actualKeys.join(", ")}`);
  }
  if (rosterEntry.score !== null) {
    throw new Error("Unsubmitted scores must be masked.");
  }
  if (rosterEntry.is_self || rosterEntry.is_host || rosterEntry.has_left) {
    throw new Error("Roster identity and departure flags must be derived safely.");
  }
});

Deno.test("live quiz roster retains submitted score and safe identity flags", () => {
  const participant = {
    user_id: "host-id",
    display_name: "Host",
    score: 9,
    is_connected: false,
    is_submitted: true,
    left_at: "2026-01-01T00:01:00Z",
  };
  const rosterEntry = sanitizeLiveQuizRosterParticipant(participant, "host-id", "host-id");

  if (rosterEntry.score !== 9 || !rosterEntry.is_self || !rosterEntry.is_host || !rosterEntry.has_left) {
    throw new Error("Submitted score and safe flags should remain available.");
  }
});
