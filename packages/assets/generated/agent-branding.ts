// AUTO-GENERATED FILE. DO NOT EDIT.
// source: packages/assets/branding/agent-branding.json (version 1.0.0)

export type AgentBrandingId =
  | "OPENAI_CODEX"
  | "CHATGPT"
  | "CLAUDE"
  | "CLAUDE_CODE"
  | "OPENCLAW"

export type AgentBrandingColors = {
  gradientStart: string
  gradientEnd: string
  primaryText: string
  secondaryText: string
  surface: string
  border?: string
  glow?: string
}

export type AgentBrandingTheme = {
  id: AgentBrandingId
  displayName: string
  logoAsset: string | null
  colors: AgentBrandingColors
}

export type AgentBrandingFallbackTheme = Omit<AgentBrandingTheme, "id">

export const AGENT_BRANDING = {
  "version": "1.0.0",
  "fallback": {
    "displayName": "Default",
    "logoAsset": null,
    "colors": {
      "gradientStart": "#2F80ED",
      "gradientEnd": "#56CCF2",
      "primaryText": "#FFFFFF",
      "secondaryText": "#EAF4FF",
      "surface": "#0F172A",
      "border": "#93C5FD",
      "glow": "#60A5FA"
    }
  },
  "agents": [
    {
      "id": "OPENAI_CODEX",
      "displayName": "OpenAI Codex",
      "logoAsset": "external/icons/openaicodex.png",
      "colors": {
        "gradientStart": "#AAB3FF",
        "gradientEnd": "#3F5BFF",
        "primaryText": "#FFFFFF",
        "secondaryText": "#E6E9FF",
        "surface": "#E8ECFF",
        "border": "#BFC8FF",
        "glow": "#7B8DFF"
      }
    },
    {
      "id": "CHATGPT",
      "displayName": "ChatGPT",
      "logoAsset": "external/icons/chatgpt.png",
      "colors": {
        "gradientStart": "#10A37F",
        "gradientEnd": "#30D5A7",
        "primaryText": "#032E2A",
        "secondaryText": "#065F46",
        "surface": "#D1FAE5",
        "border": "#6EE7B7",
        "glow": "#34D399"
      }
    },
    {
      "id": "CLAUDE",
      "displayName": "Claude",
      "logoAsset": "external/icons/claude.png",
      "colors": {
        "gradientStart": "#D97706",
        "gradientEnd": "#F59E0B",
        "primaryText": "#431407",
        "secondaryText": "#7C2D12",
        "surface": "#FEF3C7",
        "border": "#FCD34D",
        "glow": "#FBBF24"
      }
    },
    {
      "id": "CLAUDE_CODE",
      "displayName": "Claude Code",
      "logoAsset": "external/icons/claudecode.png",
      "colors": {
        "gradientStart": "#F57529",
        "gradientEnd": "#ED9E45",
        "primaryText": "#FFFFFF",
        "secondaryText": "#FFE7D6",
        "surface": "#7C2D12",
        "border": "#FDBA74",
        "glow": "#FB923C"
      }
    },
    {
      "id": "OPENCLAW",
      "displayName": "OpenClaw",
      "logoAsset": "external/icons/openclaw.png",
      "colors": {
        "gradientStart": "#F64E53",
        "gradientEnd": "#BD2430",
        "primaryText": "#FFFFFF",
        "secondaryText": "#FFE7EA",
        "surface": "#FFE5E8",
        "border": "#FCA5AC",
        "glow": "#FB7185"
      }
    }
  ]
} as const

export const AGENT_BRANDING_BY_ID: Record<AgentBrandingId, AgentBrandingTheme> =
  Object.fromEntries(AGENT_BRANDING.agents.map((theme) => [theme.id, theme])) as Record<AgentBrandingId, AgentBrandingTheme>
