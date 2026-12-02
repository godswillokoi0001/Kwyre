import { describe, expect, it } from "vitest";
import {
  advanceProgressState,
  finishProgressState,
  initialProgressState,
  retargetProgressState,
  startProgressState,
  type ProgressStage,
} from "@/lib/ui/useDynamicProgress";

const STAGES: ProgressStage[] = [
  { key: "one", label: "First stage", detail: "Starting.", expectedSeconds: 4 },
  { key: "two", label: "Second stage", detail: "Working.", expectedSeconds: 6 },
  { key: "three", label: "Third stage", detail: "Finishing.", expectedSeconds: 2 },
];

function run(steps: number, state = startProgressState(STAGES)) {
  let next = state;
  for (let step = 0; step < steps; step += 1) {
    next = advanceProgressState(next, STAGES);
  }
  return next;
}

describe("useDynamicProgress engine", () => {
  it("counts elapsed seconds and adapts a positive ETA every second", () => {
    const started = startProgressState(STAGES);
    expect(started.elapsedSeconds).toBe(0);
    expect(started.estimatedSecondsLeft).toBeNull();

    const one = run(1);
    expect(one.elapsedSeconds).toBe(1);
    expect(one.progressPercent).toBeGreaterThan(0);
    expect(one.estimatedSecondsLeft).toBeGreaterThan(0);

    const three = run(3);
    expect(three.elapsedSeconds).toBe(3);
    expect(three.estimatedSecondsLeft).toBeGreaterThan(0);
    expect(three.progressPercent).toBeLessThanOrEqual(95);
  });

  it("advances through stages on their expected boundaries", () => {
    expect(run(3).stageIndex).toBe(0);
    expect(run(4).stageIndex).toBe(1);
    expect(run(5).stageIndex).toBe(1);
    expect(run(10).stageIndex).toBe(2);
    expect(run(10).currentStageLabel).toBe("Third stage");
  });

  it("adapts the ETA when a step runs long and never goes negative", () => {
    const four = run(4);
    const ten = run(10);
    const thirty = run(30);

    expect(ten.estimatedSecondsLeft).toBeGreaterThanOrEqual(0);
    expect(thirty.estimatedSecondsLeft).toBeGreaterThanOrEqual(0);
    expect(thirty.progressPercent).toBeLessThanOrEqual(95);
    expect(thirty.elapsedSeconds).toBe(30);
    expect(thirty.detailNote).toContain("Still working through live data");
    expect(four.estimatedSecondsLeft).toBeGreaterThanOrEqual(0);
  });

  it("keeps a clean long-step note after six seconds on one step", () => {
    const longStage: ProgressStage[] = [
      { key: "long", label: "A long step", detail: "Working.", expectedSeconds: 6 },
    ];
    let state = startProgressState(longStage);
    for (let step = 0; step < 5; step += 1) {
      state = advanceProgressState(state, longStage);
    }
    expect(state.detailNote).toBe("Working.");
    state = advanceProgressState(state, longStage);
    expect(state.detailNote).toBe("Working. Still working through live data…");
  });

  it("retargets immediately when a live stage changes", () => {
    const two = run(2);
    const retargeted = retargetProgressState(two, STAGES, 2);
    expect(retargeted.stageIndex).toBe(2);
    expect(retargeted.stageEnteredAt).toBe(2);
    expect(retargeted.currentStageLabel).toBe("Third stage");
    expect(retargeted.progressPercent).toBe(two.progressPercent);
  });

  it("clamps an overrun stage at 95% and a zero ETA", () => {
    let state = startProgressState([{ key: "only", label: "Only stage", expectedSeconds: 1 }]);
    for (let step = 0; step < 20; step += 1) {
      state = advanceProgressState(state, [{ key: "only", label: "Only stage", expectedSeconds: 1 }]);
    }
    expect(state.estimatedSecondsLeft).toBe(0);
    expect(state.progressPercent).toBe(95);
    expect(state.estimatedSecondsLeft).not.toBeLessThan(0);
  });

  it("resets on finish and starts the next run from zero", () => {
    const running = run(9);
    const finished = finishProgressState(running);

    expect(finished.isRunning).toBe(false);
    expect(finished.progressPercent).toBe(100);
    expect(finished.elapsedSeconds).toBe(0);
    expect(finished.estimatedSecondsLeft).toBe(0);

    const initial = initialProgressState(STAGES);
    expect(initial.progressPercent).toBe(0);
    expect(initial.elapsedSeconds).toBe(0);
    expect(initial.estimatedSecondsLeft).toBeNull();

    const restarted = startProgressState(STAGES);
    expect(restarted.isRunning).toBe(true);
    expect(restarted.progressPercent).toBe(0);
    expect(restarted.elapsedSeconds).toBe(0);
  });
});
