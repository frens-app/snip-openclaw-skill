// AUTO-GENERATED FILE. DO NOT EDIT.
// source: packages/assets/branding/agent-branding.json (version 1.0.0)

import UIKit

enum AgentBrandingGenerated {
  static let version = "1.0.0"

  static let allowedIDs: Set<String> = ["OPENAI_CODEX", "CHATGPT", "CLAUDE", "CLAUDE_CODE", "OPENCLAW"]

  static let fallback = AgentBrandTheme(
    id: "FALLBACK",
    displayName: "Default",
    logoAsset: nil,
    colors: AgentBrandColors(
      gradientStartHex: "#2F80ED",
      gradientEndHex: "#56CCF2",
      primaryTextHex: "#FFFFFF",
      secondaryTextHex: "#EAF4FF",
      surfaceHex: "#0F172A",
      borderHex: "#93C5FD",
      glowHex: "#60A5FA"
    )
  )

  static let themesByID: [String: AgentBrandTheme] = [
    "OPENAI_CODEX": AgentBrandTheme(
      id: "OPENAI_CODEX",
      displayName: "OpenAI Codex",
      logoAsset: "external/icons/openaicodex.png",
      colors: AgentBrandColors(
        gradientStartHex: "#AAB3FF",
        gradientEndHex: "#3F5BFF",
        primaryTextHex: "#FFFFFF",
        secondaryTextHex: "#E6E9FF",
        surfaceHex: "#E8ECFF",
        borderHex: "#BFC8FF",
        glowHex: "#7B8DFF"
      )
    ),
    "CHATGPT": AgentBrandTheme(
      id: "CHATGPT",
      displayName: "ChatGPT",
      logoAsset: "external/icons/chatgpt.png",
      colors: AgentBrandColors(
        gradientStartHex: "#10A37F",
        gradientEndHex: "#30D5A7",
        primaryTextHex: "#032E2A",
        secondaryTextHex: "#065F46",
        surfaceHex: "#D1FAE5",
        borderHex: "#6EE7B7",
        glowHex: "#34D399"
      )
    ),
    "CLAUDE": AgentBrandTheme(
      id: "CLAUDE",
      displayName: "Claude",
      logoAsset: "external/icons/claude.png",
      colors: AgentBrandColors(
        gradientStartHex: "#D97706",
        gradientEndHex: "#F59E0B",
        primaryTextHex: "#431407",
        secondaryTextHex: "#7C2D12",
        surfaceHex: "#FEF3C7",
        borderHex: "#FCD34D",
        glowHex: "#FBBF24"
      )
    ),
    "CLAUDE_CODE": AgentBrandTheme(
      id: "CLAUDE_CODE",
      displayName: "Claude Code",
      logoAsset: "external/icons/claudecode.png",
      colors: AgentBrandColors(
        gradientStartHex: "#F57529",
        gradientEndHex: "#ED9E45",
        primaryTextHex: "#FFFFFF",
        secondaryTextHex: "#FFE7D6",
        surfaceHex: "#7C2D12",
        borderHex: "#FDBA74",
        glowHex: "#FB923C"
      )
    ),
    "OPENCLAW": AgentBrandTheme(
      id: "OPENCLAW",
      displayName: "OpenClaw",
      logoAsset: "external/icons/openclaw.png",
      colors: AgentBrandColors(
        gradientStartHex: "#F64E53",
        gradientEndHex: "#BD2430",
        primaryTextHex: "#FFFFFF",
        secondaryTextHex: "#FFE7EA",
        surfaceHex: "#FFE5E8",
        borderHex: "#FCA5AC",
        glowHex: "#FB7185"
      )
    )
  ]
}
