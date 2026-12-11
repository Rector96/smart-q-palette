import { describe, expect, it } from "vitest";
import { summarizeQuestionExplanation } from "./questionExplanation";

describe("summarizeQuestionExplanation", () => {
  it("uses the conclusion sentence from a long structured explanation", () => {
    const explanation = [
      "1. **Definition of the options**",
      "- The lytic cycle produces copies of a virus.",
      "- The lysogenic cycle integrates viral DNA into the host chromosome.",
      "4. **Conclusion** Because the lysogenic cycle integrates viral DNA into the host genome, option B is correct. The other options describe different processes.",
    ].join("\n");

    expect(summarizeQuestionExplanation(explanation)).toBe(
      "Because the lysogenic cycle integrates viral DNA into the host genome, option B is correct.",
    );
  });

  it("keeps an already-short explanation unchanged", () => {
    expect(summarizeQuestionExplanation("The lysogenic cycle integrates viral DNA into its host.")).toBe(
      "The lysogenic cycle integrates viral DNA into its host.",
    );
  });

  it("limits long summaries to a short preview", () => {
    const explanation = `${"This is a very detailed explanation that keeps going ".repeat(10)}.`;

    expect(summarizeQuestionExplanation(explanation).length).toBeLessThanOrEqual(201);
  });
});
