import { describe, expect, it } from "vitest";
import { finalAnswer, keepKnownLinks } from "@/lib/ai/clean-answer";

describe("assistant reply clean-up", () => {
  it("drops the model's planning", () => {
    expect(finalAnswer("The user asks X. I should...\n<answer>Not announced yet.</answer>")).toBe("Not announced yet.");
    expect(finalAnswer("<think>hmm</think>Plain reply")).toBe("Plain reply");
    expect(finalAnswer("plan <answer>Cut off")).toBe("Cut off");
    expect(finalAnswer("<answer></answer>")).toBe("");
  });

  it("removes invented links and keeps real ones", () => {
    const known = ["https://news.example/results?id=1"];
    expect(keepKnownLinks("[Calendar](https://www.srmist.edu.in/academic-calendar)", known)).toBe("Calendar");
    expect(keepKnownLinks("[News](https://news.example/results)", known)).toBe("[News](https://news.example/results)");
    expect(keepKnownLinks("[Portal](https://sp.srmist.edu.in)", known)).toBe("[Portal](https://sp.srmist.edu.in)");
    expect(keepKnownLinks("[Unit 3](/study?subject=os&open=1)", known)).toBe("[Unit 3](/study?subject=os&open=1)");
    expect(keepKnownLinks("[Bad](//evil.example)", known)).toBe("Bad");
    expect(keepKnownLinks("See https://made-up.example/page.", known)).toBe("See made-up.example");
  });
});
