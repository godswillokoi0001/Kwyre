"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export interface ProgressStage {
  key: string;
  label: string;
  detail?: string;
  expectedSeconds?: number;
  weight?: number;
}

export interface DynamicProgressSnapshot {
  elapsedSeconds: number;
  stageIndex: number;
  stageKey: string;
  currentStageLabel: string;
  detailNote: string;
  progressPercent: number;
  estimatedSecondsLeft: number | null;
}

export interface DynamicProgressState extends DynamicProgressSnapshot {
  isRunning: boolean;
  stageEnteredAt: number;
  completedActualSeconds: number;
  completedExpectedSeconds: number;
}

const DEFAULT_SECONDS_PER_STAGE = 8;
const MAX_RUNNING_PROGRESS = 95;
const LONG_STAGE_SECONDS = 6;
const LONG_STAGE_NOTE = "Still working through live data…";

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function validIndex(index: number | null | undefined, length: number): number | null {
  if (typeof index !== "number" || !Number.isFinite(index) || length === 0) return null;
  return clamp(Math.floor(index), 0, length - 1);
}

export function progressStageDurations(
  stages: ProgressStage[],
  baselineSeconds?: number,
): number[] {
  if (stages.length === 0) {
    return [baselineSeconds && baselineSeconds > 0 ? baselineSeconds : DEFAULT_SECONDS_PER_STAGE];
  }

  const explicitTotal = stages.reduce(
    (sum, stage) => sum + (stage.expectedSeconds && stage.expectedSeconds > 0 ? stage.expectedSeconds : 0),
    0,
  );
  const unspecified = stages.filter(
    (stage) => !stage.expectedSeconds || stage.expectedSeconds <= 0,
  );
  const targetTotal =
    baselineSeconds && baselineSeconds > 0
      ? baselineSeconds
      : Math.max(DEFAULT_SECONDS_PER_STAGE, stages.length * DEFAULT_SECONDS_PER_STAGE);
  const shareTotal = Math.max(unspecified.length * 2, targetTotal - explicitTotal);
  const weightTotal = unspecified.reduce(
    (sum, stage) => sum + (stage.weight && stage.weight > 0 ? stage.weight : 1),
    0,
  );

  return stages.map((stage) => {
    if (stage.expectedSeconds && stage.expectedSeconds > 0) return stage.expectedSeconds;
    const weight = stage.weight && stage.weight > 0 ? stage.weight : 1;
    return Math.max(2, (shareTotal * weight) / Math.max(1, weightTotal));
  });
}

function autoStageIndex(elapsedSeconds: number, durations: number[]): number {
  let boundary = 0;
  for (let index = 0; index < durations.length; index += 1) {
    boundary += durations[index];
    if (elapsedSeconds < boundary) return index;
  }
  return Math.max(0, durations.length - 1);
}

function detailFor(stage: ProgressStage | undefined, stageElapsedSeconds: number): string {
  const base = stage?.detail || stage?.label || "Working through the live data…";
  if (stageElapsedSeconds >= LONG_STAGE_SECONDS && !base.includes(LONG_STAGE_NOTE)) {
    return `${base} ${LONG_STAGE_NOTE}`;
  }
  return base;
}

function snapshotFor(
  state: DynamicProgressState,
  stages: ProgressStage[],
  elapsedSeconds: number,
): DynamicProgressState {
  const stage = stages[state.stageIndex];
  const stageElapsedSeconds = Math.max(0, elapsedSeconds - state.stageEnteredAt);
  return {
    ...state,
    elapsedSeconds,
    stageKey: stage?.key ?? "working",
    currentStageLabel: stage?.label || "Working through the live data…",
    detailNote: detailFor(stage, stageElapsedSeconds),
  };
}

export function initialProgressState(
  stages: ProgressStage[],
  activeStageIndex?: number | null,
): DynamicProgressState {
  const index =
    validIndex(activeStageIndex, stages.length) ?? (stages.length > 0 ? 0 : 0);
  const stage = stages[index];
  return {
    isRunning: false,
    elapsedSeconds: 0,
    stageIndex: index,
    stageKey: stage?.key ?? "working",
    currentStageLabel: stage?.label || "Preparing live action…",
    detailNote: stage?.detail || stage?.label || "Getting the next step ready…",
    progressPercent: 0,
    estimatedSecondsLeft: null,
    stageEnteredAt: 0,
    completedActualSeconds: 0,
    completedExpectedSeconds: 0,
  };
}

export function startProgressState(
  stages: ProgressStage[],
  activeStageIndex?: number | null,
): DynamicProgressState {
  return {
    ...initialProgressState(stages, activeStageIndex),
    isRunning: true,
  };
}

export function finishProgressState(state: DynamicProgressState): DynamicProgressState {
  return {
    ...state,
    isRunning: false,
    elapsedSeconds: 0,
    stageIndex: 0,
    stageKey: "complete",
    currentStageLabel: "Ready for the next step",
    detailNote: "Complete. Your next action is ready.",
    progressPercent: 100,
    estimatedSecondsLeft: 0,
    stageEnteredAt: 0,
    completedActualSeconds: 0,
    completedExpectedSeconds: 0,
  };
}

export function retargetProgressState(
  state: DynamicProgressState,
  stages: ProgressStage[],
  activeStageIndex?: number | null,
  baselineSeconds?: number,
): DynamicProgressState {
  const durations = progressStageDurations(stages, baselineSeconds);
  const desired =
    validIndex(activeStageIndex, stages.length) ??
    autoStageIndex(state.elapsedSeconds, durations);

  if (desired === state.stageIndex) return snapshotFor(state, stages, state.elapsedSeconds);

  const completedActualSeconds =
    state.completedActualSeconds + Math.max(0, state.elapsedSeconds - state.stageEnteredAt);
  const completedExpectedSeconds =
    state.completedExpectedSeconds + (durations[state.stageIndex] ?? 0);

  return snapshotFor(
    {
      ...state,
      stageIndex: desired,
      stageEnteredAt: state.elapsedSeconds,
      completedActualSeconds,
      completedExpectedSeconds,
    },
    stages,
    state.elapsedSeconds,
  );
}

export function advanceProgressState(
  state: DynamicProgressState,
  stages: ProgressStage[],
  activeStageIndex?: number | null,
  baselineSeconds?: number,
): DynamicProgressState {
  const durations = progressStageDurations(stages, baselineSeconds);
  const nextElapsed = state.elapsedSeconds + 1;
  const desired =
    validIndex(activeStageIndex, stages.length) ?? autoStageIndex(nextElapsed, durations);

  let completedActualSeconds = state.completedActualSeconds;
  let completedExpectedSeconds = state.completedExpectedSeconds;
  let stageEnteredAt = state.stageEnteredAt;

  if (desired !== state.stageIndex) {
    completedActualSeconds += Math.max(0, state.elapsedSeconds - state.stageEnteredAt);
    completedExpectedSeconds += durations[state.stageIndex] ?? 0;
    stageEnteredAt = nextElapsed;
  }

  const stageElapsedSeconds = Math.max(0, nextElapsed - stageEnteredAt);
  const currentDuration = durations[desired] ?? 0;
  const totalDuration = durations.reduce((sum, duration) => sum + duration, 0) || 1;
  const before = durations
    .slice(0, desired)
    .reduce((sum, duration) => sum + duration, 0);
  const consumed = before + Math.min(currentDuration, stageElapsedSeconds);

  const observedSpeed =
    completedExpectedSeconds > 0
      ? clamp(completedActualSeconds / completedExpectedSeconds, 0.6, 2.5)
      : 1;
  const overrunSpeed =
    currentDuration > 0 && stageElapsedSeconds > currentDuration
      ? Math.min(3, stageElapsedSeconds / currentDuration)
      : 1;
  const speedFactor = Math.max(observedSpeed, overrunSpeed);

  const remainingCurrent = Math.max(0, currentDuration - stageElapsedSeconds);
  const remainingAfter = durations
    .slice(desired + 1)
    .reduce((sum, duration) => sum + duration, 0);
  const estimatedSecondsLeft = Math.max(
    0,
    Math.ceil((remainingCurrent + remainingAfter) * speedFactor),
  );

  const rawProgress = Math.min(
    MAX_RUNNING_PROGRESS,
    (MAX_RUNNING_PROGRESS * consumed) / totalDuration,
  );
  const progressPercent = clamp(
    Math.max(state.progressPercent, Math.round(rawProgress)),
    nextElapsed > 0 ? 1 : 0,
    MAX_RUNNING_PROGRESS,
  );

  return snapshotFor(
    {
      ...state,
      isRunning: true,
      stageIndex: desired,
      stageEnteredAt,
      completedActualSeconds,
      completedExpectedSeconds,
      progressPercent,
      estimatedSecondsLeft,
    },
    stages,
    nextElapsed,
  );
}

export interface UseDynamicProgressOptions {
  isRunning: boolean;
  stages: ProgressStage[];
  activeStageIndex?: number | null;
  baselineSeconds?: number;
}

export interface UseDynamicProgressResult extends DynamicProgressSnapshot {
  isComplete: boolean;
  etaLabel: string;
  elapsedLabel: string;
  canCancel: boolean;
  cancel: () => void;
}

export function useDynamicProgress({
  isRunning,
  stages,
  activeStageIndex,
  baselineSeconds,
  onCancel,
}: UseDynamicProgressOptions & { onCancel?: () => void }): UseDynamicProgressResult {
  const stagesRef = useRef(stages);
  stagesRef.current = stages;
  const stageSignature = useMemo(
    () =>
      stages
        .map(
          (stage) =>
            `${stage.key}:${stage.label}:${stage.detail ?? ""}:${stage.expectedSeconds ?? ""}:${
              stage.weight ?? ""
            }`,
        )
        .join("|"),
    [stages],
  );
  const [state, setState] = useState<DynamicProgressState>(() =>
    initialProgressState(stages, activeStageIndex),
  );

  useEffect(() => {
    if (!isRunning) {
      setState((previous) =>
        previous.isRunning ? finishProgressState(previous) : previous,
      );
      return;
    }

    setState((previous) =>
      previous.isRunning
        ? retargetProgressState(
            previous,
            stagesRef.current,
            activeStageIndex,
            baselineSeconds,
          )
        : startProgressState(stagesRef.current, activeStageIndex),
    );

    const timer = window.setInterval(() => {
      setState((previous) =>
        previous.isRunning
          ? advanceProgressState(
              previous,
              stagesRef.current,
              activeStageIndex,
              baselineSeconds,
            )
          : previous,
      );
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isRunning, stageSignature, activeStageIndex, baselineSeconds]);

  const cancel = useCallback(() => onCancel?.(), [onCancel]);
  const visibleState =
    isRunning && !state.isRunning
      ? startProgressState(stages, activeStageIndex)
      : state;
  const isComplete = !visibleState.isRunning && visibleState.progressPercent === 100;
  const etaLabel = isComplete
    ? "Complete"
    : visibleState.estimatedSecondsLeft === null
      ? "Calculating timing…"
      : visibleState.estimatedSecondsLeft <= 0
        ? "Finishing…"
        : `~${visibleState.estimatedSecondsLeft}s left`;

  return {
    elapsedSeconds: visibleState.elapsedSeconds,
    stageIndex: visibleState.stageIndex,
    stageKey: visibleState.stageKey,
    currentStageLabel: visibleState.currentStageLabel,
    detailNote: visibleState.detailNote,
    progressPercent: visibleState.progressPercent,
    estimatedSecondsLeft: visibleState.estimatedSecondsLeft,
    isComplete,
    etaLabel,
    elapsedLabel: `${visibleState.elapsedSeconds}s`,
    canCancel: Boolean(onCancel),
    cancel,
  };
}
