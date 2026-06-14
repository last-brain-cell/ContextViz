/** A stable-ish color per tool for the timeline flame view. Known tools get
 *  curated hues; anything else is hashed into a pleasant range. */
const KNOWN: Record<string, string> = {
  Read: "#5bb8ff",
  Bash: "#ff8a3c",
  Edit: "#ffd24c",
  Write: "#ff6b8a",
  Grep: "#5be9c0",
  Glob: "#41d6a8",
  Agent: "#9b8cff",
  Task: "#8b7cff",
  ToolSearch: "#7dd3fc",
  TaskCreate: "#c792ea",
  TaskUpdate: "#b07fe0",
  ExitPlanMode: "#8c93a1",
  WebFetch: "#5beadf",
  WebSearch: "#4fd0e0",
};

export function toolColor(tool: string): string {
  if (KNOWN[tool]) return KNOWN[tool];
  let h = 0;
  for (let i = 0; i < tool.length; i++) h = (h * 31 + tool.charCodeAt(i)) % 360;
  return `hsl(${h}, 62%, 64%)`;
}
