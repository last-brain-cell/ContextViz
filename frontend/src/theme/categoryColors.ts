/** Stable color + label per Context X-ray category. Colors are CSS vars from
 *  index.css so SVG fills and DOM swatches stay in sync. */
export interface CategoryMeta {
  label: string;
  color: string;
  hint: string;
}

export const CATEGORY_META: Record<string, CategoryMeta> = {
  system: {
    label: "System + tools",
    color: "var(--color-cat-system)",
    hint: "Base system prompt and tool definitions (estimated remainder).",
  },
  tools: {
    label: "Tool results",
    color: "var(--color-cat-tools)",
    hint: "Output returned from tool calls — often the biggest bloat.",
  },
  history: {
    label: "Conversation",
    color: "var(--color-cat-history)",
    hint: "User prompts, assistant replies, and tool-call inputs.",
  },
  thinking: {
    label: "Thinking",
    color: "var(--color-cat-thinking)",
    hint: "Extended-thinking reasoning blocks.",
  },
  mcp: {
    label: "MCP instructions",
    color: "var(--color-cat-mcp)",
    hint: "Instruction blocks injected by connected MCP servers.",
  },
  skills: {
    label: "Skill listing",
    color: "var(--color-cat-skills)",
    hint: "The catalog of available skills.",
  },
  memory: {
    label: "CLAUDE.md",
    color: "var(--color-cat-memory)",
    hint: "Project/user memory files pulled into context.",
  },
  images: {
    label: "Images",
    color: "var(--color-cat-images)",
    hint: "Inline images (cannot be cached cheaply).",
  },
};

export function categoryMeta(key: string): CategoryMeta {
  return (
    CATEGORY_META[key] ?? {
      label: key,
      color: "var(--color-faint)",
      hint: "",
    }
  );
}
