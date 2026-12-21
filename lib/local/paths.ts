import path from "node:path"

/**
 * Where the app keeps its database, media and logs. `OPENSTUDIO_DATA` wins;
 * otherwise `../data` next to the app folder.
 */
export function dataDir() {
  // Always absolute: storage keys are checked against this root.
  return path.resolve(process.env.OPENSTUDIO_DATA ?? path.join(process.cwd(), "..", "data"))
}
