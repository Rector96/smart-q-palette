import { describe, expect, it } from "vitest";
import { mergeQuizAnswers, parsePendingQuizAnswers, removeSyncedQuizAnswer } from "./quiz-answer-recovery";

describe("Live Quiz answer recovery", () => {
  it("restores only valid question indexes and answer choices", () => {
    expect(parsePendingQuizAnswers(JSON.stringify({ "0": "A", "1": null, "-1": "B", "x": "C", "2": "Z" })))
      .toEqual({ 0: "A", 1: null });
  });

  it("safely handles missing, malformed, and non-object storage", () => {
    expect(parsePendingQuizAnswers(null)).toEqual({});
    expect(parsePendingQuizAnswers("{broken")).toEqual({});
    expect(parsePendingQuizAnswers("[]")).toEqual({});
  });

  it("keeps local pending answers ahead of stale server answers", () => {
    expect(mergeQuizAnswers({ 0: "A", 1: "B" }, { 1: "D", 2: "C" }))
      .toEqual({ 0: "A", 1: "D", 2: "C" });
  });

  it("does not erase a newer answer when an older request completes", () => {
    expect(removeSyncedQuizAnswer({ 3: "D" }, 3, "B")).toEqual({ 3: "D" });
    expect(removeSyncedQuizAnswer({ 3: "B" }, 3, "B")).toEqual({});
  });
});
