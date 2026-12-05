import { describe, expect, it } from "vitest";
import {
  getLegacyRoomLookup,
  shouldBlockAssignedRoomInLegacyLiveQuiz,
} from "../../supabase/functions/live-quiz/legacy-room-guard.ts";

describe("legacy Live Quiz assigned-room guard", () => {
  it.each(["join", "get", "start", "submit", "results"])(
    "blocks %s for assigned rooms",
    (action) => {
      const body = action === "join" || action === "get"
        ? { room_code: "ROOM1" }
        : { room_id: "room-1" };
      expect(shouldBlockAssignedRoomInLegacyLiveQuiz(action, body, "assigned")).toBe(true);
    },
  );

  it("blocks an assigned rematch using only oldRoomId", () => {
    const body = { oldRoomId: "assigned-room" };

    expect(getLegacyRoomLookup("rematch", body)).toEqual({
      column: "id",
      value: "assigned-room",
    });
    expect(shouldBlockAssignedRoomInLegacyLiveQuiz("rematch", body, "assigned")).toBe(true);
  });

  it("preserves the existing room_id rematch payload", () => {
    expect(getLegacyRoomLookup("rematch", { room_id: "live-room" })).toEqual({
      column: "id",
      value: "live-room",
    });
  });

  it("leaves a missing rematch room ID for the handler's existing validation", () => {
    expect(getLegacyRoomLookup("rematch", {})).toBeNull();
  });

  it("preserves access to live rooms", () => {
    expect(shouldBlockAssignedRoomInLegacyLiveQuiz("join", { room_code: "LIVE1" }, "live")).toBe(false);
  });

  it("does not apply the room guard to unrelated actions", () => {
    expect(getLegacyRoomLookup("generate", { room_id: "room-1" })).toBeNull();
    expect(shouldBlockAssignedRoomInLegacyLiveQuiz("generate", { room_id: "room-1" }, "assigned")).toBe(false);
  });
});
