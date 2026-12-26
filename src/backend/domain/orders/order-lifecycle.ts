import {
  deliverySeconds,
  stages,
  stageSeconds,
} from "../../../shared/constants/order";
export function stage(seconds: number, cancelled = false) {
  return stages[
    cancelled
      ? 5
      : seconds >= deliverySeconds
        ? 4
        : seconds >= stageSeconds[3]
          ? 3
          : seconds >= stageSeconds[2]
            ? 2
            : seconds >= stageSeconds[1]
              ? 1
              : 0
  ];
}
