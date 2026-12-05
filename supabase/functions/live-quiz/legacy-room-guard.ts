const roomScopedActions = new Set([
  "join",
  "get",
  "rematch",
  "results",
  "submit",
  "finalize",
  "pause",
  "resume",
  "end",
  "end_now",
  "lock",
  "unlock",
  "set_lock",
  "start",
  "advance",
]);

export function getLegacyRoomLookup(
  action: string,
  body: Record<string, unknown>,
): { column: "room_code" | "id"; value: string } | null {
  if (!roomScopedActions.has(action)) return null;

  if (action === "join" || action === "get") {
    const roomCode = typeof body.room_code === "string" ? body.room_code.trim().toUpperCase() : "";
    return roomCode ? { column: "room_code", value: roomCode } : null;
  }

  const roomId = action === "rematch" && typeof body.oldRoomId === "string" && body.oldRoomId
    ? body.oldRoomId
    : body.room_id;
  return typeof roomId === "string" && roomId ? { column: "id", value: roomId } : null;
}

export function shouldBlockAssignedRoomInLegacyLiveQuiz(
  action: string,
  body: Record<string, unknown>,
  sessionMode: string | null | undefined,
): boolean {
  return sessionMode === "assigned" && getLegacyRoomLookup(action, body) !== null;
}
