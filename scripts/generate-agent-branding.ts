import fs from "node:fs"
import path from "node:path"

const rootDir = path.resolve(__dirname, "..")
const brandingPath = path.join(rootDir, "packages/assets/branding/agent-branding.json")
const generatedCssPath = path.join(rootDir, "packages/assets/generated/agent-branding.css")
const generatedTsPath = path.join(rootDir, "packages/assets/generated/agent-branding.ts")
const generatedSwiftPath = path.join(
  rootDir,
  "apps/ios-native/Sources/Core/Branding/AgentBranding.generated.swift"
)

const isCheckMode = process.argv.includes("--check")

type AgentId = "OPENAI_CODEX" | "CHATGPT" | "CLAUDE" | "CLAUDE_CODE" | "OPENCLAW"

type ThemeColors = {
  gradientStart: string
  gradientEnd: string
  primaryText: string
  secondaryText: string
  surface: string
  border?: string
  glow?: string
}

type Theme = {
  id: AgentId
  displayName: string
  logoAsset: string | null
  colors: ThemeColors
}

type FallbackTheme = Omit<Theme, "id"> & { id?: never }

type Tokens = {
  version: string
  fallback: FallbackTheme
  agents: Theme[]
}

const allowedIds: ReadonlySet<string> = new Set([
  "OPENAI_CODEX",
  "CHATGPT",
  "CLAUDE",
  "CLAUDE_CODE",
  "OPENCLAW"
])

const hexColorPattern = /^#[0-9A-F]{6}$/

function readTokens(): Tokens {
  const raw = fs.readFileSync(brandingPath, "utf-8")
  return JSON.parse(raw) as Tokens
}

function toUpperHex(hex: string): string {
  return hex.toUpperCase()
}

function assertCondition(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message)
  }
}

function validateThemeColors(colors: ThemeColors, label: string): ThemeColors {
  const requiredKeys: Array<keyof ThemeColors> = [
    "gradientStart",
    "gradientEnd",
    "primaryText",
    "secondaryText",
    "surface"
  ]

  for (const key of requiredKeys) {
    const value = colors[key]
    assertCondition(typeof value === "string" && value.length > 0, `${label}: missing colors.${key}`)
  }

  const normalized: ThemeColors = {
    gradientStart: toUpperHex(colors.gradientStart),
    gradientEnd: toUpperHex(colors.gradientEnd),
    primaryText: toUpperHex(colors.primaryText),
    secondaryText: toUpperHex(colors.secondaryText),
    surface: toUpperHex(colors.surface),
    border: colors.border ? toUpperHex(colors.border) : undefined,
    glow: colors.glow ? toUpperHex(colors.glow) : undefined
  }

  for (const [key, value] of Object.entries(normalized)) {
    if (value == null) continue
    assertCondition(hexColorPattern.test(value), `${label}: invalid hex color for ${key}: ${value}`)
  }

  return normalized
}

function validateAndNormalize(tokens: Tokens): Tokens {
  assertCondition(typeof tokens.version === "string" && tokens.version.trim().length > 0, "Missing version")
  assertCondition(tokens.fallback != null, "Missing fallback theme")
  assertCondition(Array.isArray(tokens.agents), "Missing agents array")

  const seen = new Set<string>()

  const fallback: FallbackTheme = {
    displayName: tokens.fallback.displayName,
    logoAsset: tokens.fallback.logoAsset ?? null,
    colors: validateThemeColors(tokens.fallback.colors, "fallback")
  }

  const agents = tokens.agents.map((agent, index) => {
    assertCondition(typeof agent.id === "string", `agents[${index}]: missing id`)
    assertCondition(allowedIds.has(agent.id), `agents[${index}]: unknown id ${agent.id}`)
    assertCondition(!seen.has(agent.id), `Duplicate agent id: ${agent.id}`)
    seen.add(agent.id)

    assertCondition(
      typeof agent.displayName === "string" && agent.displayName.trim().length > 0,
      `agents[${index}](${agent.id}): missing displayName`
    )

    assertCondition(
      agent.logoAsset === null || typeof agent.logoAsset === "string",
      `agents[${index}](${agent.id}): logoAsset must be string or null`
    )

    if (typeof agent.logoAsset === "string") {
      const logoPath = path.join(rootDir, "packages/assets", agent.logoAsset)
      assertCondition(fs.existsSync(logoPath), `agents[${index}](${agent.id}): logoAsset does not exist: ${agent.logoAsset}`)
    }

    return {
      ...agent,
      colors: validateThemeColors(agent.colors, `agents[${index}](${agent.id})`)
    }
  })

  return {
    version: tokens.version.trim(),
    fallback,
    agents
  }
}

function cssVarPrefix(id: string): string {
  return id.toLowerCase().replace(/_/g, "-")
}

function cssThemeLines(prefix: string, theme: FallbackTheme | Theme): string[] {
  const lines = [
    `  --agent-${prefix}-gradient-start: ${theme.colors.gradientStart};`,
    `  --agent-${prefix}-gradient-end: ${theme.colors.gradientEnd};`,
    `  --agent-${prefix}-primary-text: ${theme.colors.primaryText};`,
    `  --agent-${prefix}-secondary-text: ${theme.colors.secondaryText};`,
    `  --agent-${prefix}-surface: ${theme.colors.surface};`
  ]

  if (theme.colors.border) lines.push(`  --agent-${prefix}-border: ${theme.colors.border};`)
  if (theme.colors.glow) lines.push(`  --agent-${prefix}-glow: ${theme.colors.glow};`)

  return lines
}

function generateCss(tokens: Tokens): string {
  const lines: string[] = []
  lines.push("/* AUTO-GENERATED FILE. DO NOT EDIT. */")
  lines.push(`/* source: packages/assets/branding/agent-branding.json (version ${tokens.version}) */`)
  lines.push("")
  lines.push(":root {")
  lines.push(...cssThemeLines("fallback", tokens.fallback))

  for (const agent of tokens.agents) {
    lines.push(...cssThemeLines(cssVarPrefix(agent.id), agent))
  }

  lines.push("}")
  lines.push("")

  return lines.join("\n")
}

function generateTs(tokens: Tokens): string {
  const agentUnion = [...allowedIds].map((id) => `  | "${id}"`).join("\n")

  const tokenObject = {
    version: tokens.version,
    fallback: tokens.fallback,
    agents: tokens.agents
  }

  return `// AUTO-GENERATED FILE. DO NOT EDIT.\n// source: packages/assets/branding/agent-branding.json (version ${tokens.version})\n\nexport type AgentBrandingId =\n${agentUnion}\n\nexport type AgentBrandingColors = {\n  gradientStart: string\n  gradientEnd: string\n  primaryText: string\n  secondaryText: string\n  surface: string\n  border?: string\n  glow?: string\n}\n\nexport type AgentBrandingTheme = {\n  id: AgentBrandingId\n  displayName: string\n  logoAsset: string | null\n  colors: AgentBrandingColors\n}\n\nexport type AgentBrandingFallbackTheme = Omit<AgentBrandingTheme, \"id\">\n\nexport const AGENT_BRANDING = ${JSON.stringify(tokenObject, null, 2)} as const\n\nexport const AGENT_BRANDING_BY_ID: Record<AgentBrandingId, AgentBrandingTheme> =\n  Object.fromEntries(AGENT_BRANDING.agents.map((theme) => [theme.id, theme])) as Record<AgentBrandingId, AgentBrandingTheme>\n`
}

function swiftString(value: string | null): string {
  return value == null ? "nil" : `\"${value}\"`
}

function generateSwift(tokens: Tokens): string {
  const agentLines = tokens.agents
    .map((agent) => {
      return `    \"${agent.id}\": AgentBrandTheme(\n      id: \"${agent.id}\",\n      displayName: \"${agent.displayName}\",\n      logoAsset: ${swiftString(agent.logoAsset)},\n      colors: AgentBrandColors(\n        gradientStartHex: \"${agent.colors.gradientStart}\",\n        gradientEndHex: \"${agent.colors.gradientEnd}\",\n        primaryTextHex: \"${agent.colors.primaryText}\",\n        secondaryTextHex: \"${agent.colors.secondaryText}\",\n        surfaceHex: \"${agent.colors.surface}\",\n        borderHex: ${swiftString(agent.colors.border ?? null)},\n        glowHex: ${swiftString(agent.colors.glow ?? null)}\n      )\n    )`
    })
    .join(",\n")

  const allowedSet = [...allowedIds].map((id) => `\"${id}\"`).join(", ")

  return `// AUTO-GENERATED FILE. DO NOT EDIT.\n// source: packages/assets/branding/agent-branding.json (version ${tokens.version})\n\nimport UIKit\n\nenum AgentBrandingGenerated {\n  static let version = \"${tokens.version}\"\n\n  static let allowedIDs: Set<String> = [${allowedSet}]\n\n  static let fallback = AgentBrandTheme(\n    id: \"FALLBACK\",\n    displayName: \"${tokens.fallback.displayName}\",\n    logoAsset: ${swiftString(tokens.fallback.logoAsset)},\n    colors: AgentBrandColors(\n      gradientStartHex: \"${tokens.fallback.colors.gradientStart}\",\n      gradientEndHex: \"${tokens.fallback.colors.gradientEnd}\",\n      primaryTextHex: \"${tokens.fallback.colors.primaryText}\",\n      secondaryTextHex: \"${tokens.fallback.colors.secondaryText}\",\n      surfaceHex: \"${tokens.fallback.colors.surface}\",\n      borderHex: ${swiftString(tokens.fallback.colors.border ?? null)},\n      glowHex: ${swiftString(tokens.fallback.colors.glow ?? null)}\n    )\n  )\n\n  static let themesByID: [String: AgentBrandTheme] = [\n${agentLines}\n  ]\n}\n`
}

function assertCssVarsContainEachAgent(css: string, tokens: Tokens): void {
  for (const agent of tokens.agents) {
    const prefix = cssVarPrefix(agent.id)
    const expectedVar = `--agent-${prefix}-gradient-start:`
    assertCondition(css.includes(expectedVar), `Missing CSS var: ${expectedVar}`)
  }
}

function maybeWriteFile(filePath: string, content: string): void {
  if (isCheckMode) {
    const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf-8") : ""
    assertCondition(existing === content, `Generated file is out of date: ${path.relative(rootDir, filePath)}`)
    return
  }

  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, content)
}

function main(): void {
  const tokens = validateAndNormalize(readTokens())
  const css = generateCss(tokens)
  const ts = generateTs(tokens)
  const swift = generateSwift(tokens)

  assertCssVarsContainEachAgent(css, tokens)

  maybeWriteFile(generatedCssPath, css)
  maybeWriteFile(generatedTsPath, ts)
  maybeWriteFile(generatedSwiftPath, swift)

  if (!isCheckMode) {
    console.log("Generated agent branding artifacts:")
    console.log(`- ${path.relative(rootDir, generatedCssPath)}`)
    console.log(`- ${path.relative(rootDir, generatedTsPath)}`)
    console.log(`- ${path.relative(rootDir, generatedSwiftPath)}`)
  } else {
    console.log("Agent branding artifacts are up to date.")
  }
}

main()
