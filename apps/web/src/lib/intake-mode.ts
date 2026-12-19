export type IntakeMode = "demo" | "live";

/**
 * What the New file page is for. The demo is recorded AI on the seeded workspace: it has a sample
 * contract to try. A workspace that reads with live AI, or that starts empty (WORKSPACE_MODE=live),
 * is a real one: nothing there is a sample. The server decides this and passes it down; browser
 * code never reads the environment.
 */
export function intakeMode(env: Record<string, string | undefined>): IntakeMode {
  return env.AI_MODE === "live" || env.WORKSPACE_MODE === "live" ? "live" : "demo";
}
