import { defineConfig } from "@trigger.dev/sdk";

export default defineConfig({
  project: "proj_qazfniqlmbbprkubfrfi",
  dirs: ["./src/trigger"],
  // Max compute time per run, in seconds.
  maxDuration: 3600,
  retries: {
    enabledInDev: false,
    default: {
      maxAttempts: 3,
      minTimeoutInMs: 1000,
      maxTimeoutInMs: 10000,
      factor: 2,
      randomize: true,
    },
  },
});
