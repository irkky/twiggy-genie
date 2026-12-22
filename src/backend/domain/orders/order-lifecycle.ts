import { stages } from "../../../shared/constants/order";
export function stage(seconds: number, cancelled = false) {
  return stages[
    cancelled
      ? 5
      : seconds >= 90
        ? 4
        : seconds >= 50
          ? 3
          : seconds >= 25
            ? 2
            : seconds >= 10
              ? 1
              : 0
  ];
}
