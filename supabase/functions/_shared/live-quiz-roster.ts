export interface LiveQuizRosterParticipant {
  display_name: string;
  score: number | null;
  is_connected: boolean;
  is_submitted: boolean;
  has_left: boolean;
  is_self: boolean;
  is_host: boolean;
}

interface LiveQuizRosterParticipantRecord {
  user_id: string;
  display_name: string;
  score: number | null;
  is_connected: boolean;
  is_submitted: boolean;
  left_at: string | null;
}

export function sanitizeLiveQuizRosterParticipant(
  participant: LiveQuizRosterParticipantRecord,
  userId: string,
  hostId: string,
): LiveQuizRosterParticipant {
  return {
    display_name: participant.display_name,
    score: participant.is_submitted ? participant.score : null,
    is_connected: participant.is_connected,
    is_submitted: participant.is_submitted,
    has_left: Boolean(participant.left_at),
    is_self: participant.user_id === userId,
    is_host: participant.user_id === hostId,
  };
}
