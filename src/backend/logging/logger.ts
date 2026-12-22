export function report(event: string, error: unknown) {
  console.error(
    JSON.stringify({
      level: "error",
      event,
      at: new Date().toISOString(),
      kind: error instanceof Error ? error.name : "unknown",
    }),
  );
}
