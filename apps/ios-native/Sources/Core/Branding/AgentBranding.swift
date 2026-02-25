import UIKit

struct AgentBrandColors {
  let gradientStart: UIColor
  let gradientEnd: UIColor
  let primaryText: UIColor
  let secondaryText: UIColor
  let surface: UIColor
  let border: UIColor?
  let glow: UIColor?

  init(
    gradientStartHex: String,
    gradientEndHex: String,
    primaryTextHex: String,
    secondaryTextHex: String,
    surfaceHex: String,
    borderHex: String?,
    glowHex: String?
  ) {
    gradientStart = UIColor(hex: gradientStartHex) ?? .systemBlue
    gradientEnd = UIColor(hex: gradientEndHex) ?? .systemTeal
    primaryText = UIColor(hex: primaryTextHex) ?? .white
    secondaryText = UIColor(hex: secondaryTextHex) ?? UIColor.white.withAlphaComponent(0.9)
    surface = UIColor(hex: surfaceHex) ?? .systemBackground
    border = borderHex.flatMap { UIColor(hex: $0) }
    glow = glowHex.flatMap { UIColor(hex: $0) }
  }
}

struct AgentBrandTheme {
  let id: String
  let displayName: String
  let logoAsset: String?
  let colors: AgentBrandColors
}

enum AgentBranding {
  static var version: String { AgentBrandingGenerated.version }

  static func theme(for id: String?) -> AgentBrandTheme {
    guard let normalized = normalize(id), AgentBrandingGenerated.allowedIDs.contains(normalized) else {
      return AgentBrandingGenerated.fallback
    }
    return AgentBrandingGenerated.themesByID[normalized] ?? AgentBrandingGenerated.fallback
  }

  static func gradientColors(for id: String?) -> [CGColor] {
    let colors = theme(for: id).colors
    return [colors.gradientStart.cgColor, colors.gradientEnd.cgColor]
  }

  static func primaryTextColor(for id: String?) -> UIColor {
    theme(for: id).colors.primaryText
  }

  static func secondaryTextColor(for id: String?) -> UIColor {
    theme(for: id).colors.secondaryText
  }

  static func logoImage(for id: String?) -> UIImage? {
    switch normalize(id) {
    case "OPENAI_CODEX":
      return UIImage(named: "OpenAICodexLogo")
    case "CHATGPT":
      return UIImage(named: "ChatGPTLogo")
    case "CLAUDE":
      return UIImage(named: "ClaudeLogo")
    case "CLAUDE_CODE":
      return UIImage(named: "ClaudeCodeLogo")
    case "OPENCLAW":
      return UIImage(named: "OpenClawLogo")
    default:
      return nil
    }
  }

  private static func normalize(_ id: String?) -> String? {
    guard let id else { return nil }
    let trimmed = id.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return nil }
    return trimmed.uppercased()
  }
}

private extension UIColor {
  convenience init?(hex: String) {
    var normalized = hex.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
    if normalized.hasPrefix("#") {
      normalized.removeFirst()
    }

    guard normalized.count == 6 else { return nil }

    var value: UInt64 = 0
    guard Scanner(string: normalized).scanHexInt64(&value) else { return nil }

    let red = CGFloat((value >> 16) & 0xFF) / 255.0
    let green = CGFloat((value >> 8) & 0xFF) / 255.0
    let blue = CGFloat(value & 0xFF) / 255.0

    self.init(red: red, green: green, blue: blue, alpha: 1.0)
  }
}
