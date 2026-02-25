import UIKit
import SwiftUI

enum AgentsAccessItem: Hashable {
  case create
  case token(AgentPermissionCardModel)
}

enum AgentsAccessSelection {
  case create
  case token(String)
}

enum ConnectedToolsItem: Hashable {
  case connected(ConnectedToolCardModel)
  case available(ConnectedToolCardModel)
}

enum ConnectedToolsSelection {
  case connect(String)
  case openSettings(String)
  case openConnection(String)
}

struct AgentsAccessCollectionView: UIViewRepresentable {
  let items: [AgentsAccessItem]
  let onSelect: (AgentsAccessSelection) -> Void

  func makeUIView(context: Context) -> UICollectionView {
    let layout = UICollectionViewFlowLayout()
    layout.minimumInteritemSpacing = 12
    layout.minimumLineSpacing = 12

    let collectionView = UICollectionView(frame: .zero, collectionViewLayout: layout)
    collectionView.backgroundColor = .clear
    collectionView.showsHorizontalScrollIndicator = false
    collectionView.showsVerticalScrollIndicator = false
    collectionView.isScrollEnabled = false
    collectionView.dataSource = context.coordinator
    collectionView.delegate = context.coordinator
    collectionView.register(AgentAccessCell.self, forCellWithReuseIdentifier: AgentAccessCell.reuseID)
    return collectionView
  }

  func updateUIView(_ uiView: UICollectionView, context: Context) {
    context.coordinator.items = items
    context.coordinator.onSelect = onSelect
    uiView.reloadData()
  }

  func makeCoordinator() -> Coordinator {
    Coordinator(items: items, onSelect: onSelect)
  }

  final class Coordinator: NSObject, UICollectionViewDataSource, UICollectionViewDelegateFlowLayout {
    var items: [AgentsAccessItem]
    var onSelect: (AgentsAccessSelection) -> Void

    init(items: [AgentsAccessItem], onSelect: @escaping (AgentsAccessSelection) -> Void) {
      self.items = items
      self.onSelect = onSelect
    }

    func collectionView(_ collectionView: UICollectionView, numberOfItemsInSection section: Int) -> Int {
      items.count
    }

    func collectionView(_ collectionView: UICollectionView, cellForItemAt indexPath: IndexPath) -> UICollectionViewCell {
      guard let cell = collectionView.dequeueReusableCell(withReuseIdentifier: AgentAccessCell.reuseID, for: indexPath) as? AgentAccessCell else {
        return UICollectionViewCell()
      }

      switch items[indexPath.item] {
      case .create:
        cell.configureCreate()
      case .token(let model):
        cell.configureToken(model)
      }

      return cell
    }

    func collectionView(_ collectionView: UICollectionView, didSelectItemAt indexPath: IndexPath) {
      switch items[indexPath.item] {
      case .create:
        onSelect(.create)
      case .token(let model):
        onSelect(.token(model.id))
      }
    }

    func collectionView(
      _ collectionView: UICollectionView,
      layout collectionViewLayout: UICollectionViewLayout,
      sizeForItemAt indexPath: IndexPath
    ) -> CGSize {
      let availableWidth = collectionView.bounds.width - 12
      let width = floor(availableWidth / 2)
      return CGSize(width: width, height: width)
    }
  }
}

final class AgentAccessCell: UICollectionViewCell {
  static let reuseID = "AgentAccessCell"

  private let titleLabel = UILabel()
  private let connectedTitle = UILabel()
  private let connectedValue = UILabel()
  private let lastUsedTitle = UILabel()
  private let lastUsedValue = UILabel()
  private let plusIcon = UIImageView(image: UIImage(systemName: "plus"))
  private let logoBadgeView = UIView()
  private let logoImageView = UIImageView()
  private let gradientLayer = CAGradientLayer()

  private static let relativeFormatter: RelativeDateTimeFormatter = {
    let formatter = RelativeDateTimeFormatter()
    formatter.unitsStyle = .full
    return formatter
  }()

  override init(frame: CGRect) {
    super.init(frame: frame)
    setup()
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    gradientLayer.frame = contentView.bounds
  }

  private func setup() {
    contentView.backgroundColor = .clear
    contentView.layer.cornerRadius = 14
    contentView.layer.masksToBounds = true
    let clearSelectedView = UIView()
    clearSelectedView.backgroundColor = .clear
    selectedBackgroundView = clearSelectedView

    setGradientColors([UIColor.systemBlue.cgColor, UIColor.systemTeal.cgColor])
    gradientLayer.startPoint = CGPoint(x: 0, y: 0)
    gradientLayer.endPoint = CGPoint(x: 1, y: 1)
    contentView.layer.insertSublayer(gradientLayer, at: 0)

    plusIcon.translatesAutoresizingMaskIntoConstraints = false
    plusIcon.tintColor = .white
    plusIcon.contentMode = .scaleAspectFit

    logoImageView.translatesAutoresizingMaskIntoConstraints = false
    logoImageView.contentMode = .scaleAspectFit
    logoImageView.isHidden = true

    logoBadgeView.translatesAutoresizingMaskIntoConstraints = false
    logoBadgeView.backgroundColor = .white
    logoBadgeView.layer.cornerRadius = 8
    logoBadgeView.layer.masksToBounds = true
    logoBadgeView.layer.borderWidth = 0.5
    logoBadgeView.layer.borderColor = UIColor.black.withAlphaComponent(0.08).cgColor
    logoBadgeView.isHidden = true

    [titleLabel, connectedTitle, connectedValue, lastUsedTitle, lastUsedValue].forEach { label in
      label.translatesAutoresizingMaskIntoConstraints = false
      label.textColor = .white
      label.numberOfLines = 2
    }

    titleLabel.font = .preferredFont(forTextStyle: .headline)
    connectedTitle.font = .preferredFont(forTextStyle: .caption2)
    connectedValue.font = .preferredFont(forTextStyle: .caption1)
    lastUsedTitle.font = .preferredFont(forTextStyle: .caption2)
    lastUsedValue.font = .preferredFont(forTextStyle: .caption1)

    let stack = UIStackView(arrangedSubviews: [titleLabel, connectedTitle, connectedValue, lastUsedTitle, lastUsedValue])
    stack.translatesAutoresizingMaskIntoConstraints = false
    stack.axis = .vertical
    stack.spacing = 6

    contentView.addSubview(stack)
    contentView.addSubview(plusIcon)
    contentView.addSubview(logoBadgeView)
    logoBadgeView.addSubview(logoImageView)

    NSLayoutConstraint.activate([
      stack.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 12),
      stack.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -44),
      stack.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 12),

      logoBadgeView.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 10),
      logoBadgeView.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -10),
      logoBadgeView.widthAnchor.constraint(equalToConstant: 28),
      logoBadgeView.heightAnchor.constraint(equalToConstant: 28),

      logoImageView.centerXAnchor.constraint(equalTo: logoBadgeView.centerXAnchor),
      logoImageView.centerYAnchor.constraint(equalTo: logoBadgeView.centerYAnchor),
      logoImageView.widthAnchor.constraint(equalToConstant: 20),
      logoImageView.heightAnchor.constraint(equalToConstant: 20),

      plusIcon.centerXAnchor.constraint(equalTo: contentView.centerXAnchor),
      plusIcon.centerYAnchor.constraint(equalTo: contentView.centerYAnchor, constant: -10),
      plusIcon.widthAnchor.constraint(equalToConstant: 30),
      plusIcon.heightAnchor.constraint(equalToConstant: 30)
    ])
  }

  func configureCreate() {
    setGradientColors([UIColor.systemBlue.cgColor, UIColor.systemTeal.cgColor])
    plusIcon.isHidden = false
    logoBadgeView.isHidden = true
    logoImageView.isHidden = true
    logoImageView.image = nil
    titleLabel.textColor = .white
    connectedTitle.textColor = .white
    connectedValue.textColor = .white
    lastUsedTitle.textColor = .white
    lastUsedValue.textColor = .white

    titleLabel.text = "Create"
    titleLabel.textAlignment = .center
    titleLabel.translatesAutoresizingMaskIntoConstraints = false

    connectedTitle.text = nil
    connectedValue.text = nil
    lastUsedTitle.text = nil
    lastUsedValue.text = nil
  }

  func configureToken(_ model: AgentPermissionCardModel) {
    let platformKey = resolvedPlatformKey(platform: model.platform, agentName: model.agentName)
    setGradientColors(AgentBranding.gradientColors(for: platformKey))
    plusIcon.isHidden = true
    logoImageView.image = AgentBranding.logoImage(for: platformKey)
    let shouldShowLogo = logoImageView.image != nil
    logoBadgeView.isHidden = !shouldShowLogo
    logoImageView.isHidden = !shouldShowLogo
    titleLabel.textColor = AgentBranding.primaryTextColor(for: platformKey)
    connectedTitle.textColor = AgentBranding.secondaryTextColor(for: platformKey)
    connectedValue.textColor = AgentBranding.primaryTextColor(for: platformKey)
    lastUsedTitle.textColor = AgentBranding.secondaryTextColor(for: platformKey)
    lastUsedValue.textColor = AgentBranding.primaryTextColor(for: platformKey)

    titleLabel.text = model.agentName
    titleLabel.textAlignment = .left

    connectedTitle.text = "Connected"
    connectedValue.text = Self.relativeFormatter.localizedString(for: model.connectedAt, relativeTo: Date())
    lastUsedTitle.text = "Last used"
    lastUsedValue.text = model.lastUsedAt.map { Self.relativeFormatter.localizedString(for: $0, relativeTo: Date()) } ?? "Never"
  }

  private func resolvedPlatformKey(platform: String?, agentName: String) -> String? {
    if let platform, !platform.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      let normalized = platform.uppercased()
      if normalized == "CLAUDE_CODE" || normalized == "OPENAI_CODEX" || normalized == "OPENCLAW" {
        return normalized
      }
    }

    let loweredName = agentName.lowercased()
    if loweredName.contains("claude") {
      return "CLAUDE_CODE"
    }
    if loweredName.contains("codex") || loweredName.contains("openai") || loweredName.contains("chatgpt") {
      return "OPENAI_CODEX"
    }
    if loweredName.contains("openclaw") {
      return "OPENCLAW"
    }
    return nil
  }

  private func setGradientColors(_ colors: [CGColor]) {
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    gradientLayer.colors = colors
    CATransaction.commit()
  }
}

struct ConnectedToolsCollectionView: UIViewRepresentable {
  let items: [ConnectedToolsItem]
  let connectingSlugs: Set<String>
  let onSelect: (ConnectedToolsSelection) -> Void

  func makeUIView(context: Context) -> UICollectionView {
    let layout = UICollectionViewFlowLayout()
    layout.minimumInteritemSpacing = 12
    layout.minimumLineSpacing = 12

    let collectionView = UICollectionView(frame: .zero, collectionViewLayout: layout)
    collectionView.backgroundColor = .clear
    collectionView.showsHorizontalScrollIndicator = false
    collectionView.showsVerticalScrollIndicator = false
    collectionView.isScrollEnabled = false
    collectionView.dataSource = context.coordinator
    collectionView.delegate = context.coordinator
    collectionView.register(ConnectedToolCell.self, forCellWithReuseIdentifier: ConnectedToolCell.reuseID)
    return collectionView
  }

  func updateUIView(_ uiView: UICollectionView, context: Context) {
    context.coordinator.items = items
    context.coordinator.connectingSlugs = connectingSlugs
    context.coordinator.onSelect = onSelect
    uiView.reloadData()
  }

  func makeCoordinator() -> Coordinator {
    Coordinator(items: items, connectingSlugs: connectingSlugs, onSelect: onSelect)
  }

  final class Coordinator: NSObject, UICollectionViewDataSource, UICollectionViewDelegateFlowLayout {
    var items: [ConnectedToolsItem]
    var connectingSlugs: Set<String>
    var onSelect: (ConnectedToolsSelection) -> Void

    init(
      items: [ConnectedToolsItem],
      connectingSlugs: Set<String>,
      onSelect: @escaping (ConnectedToolsSelection) -> Void
    ) {
      self.items = items
      self.connectingSlugs = connectingSlugs
      self.onSelect = onSelect
    }

    func collectionView(_ collectionView: UICollectionView, numberOfItemsInSection section: Int) -> Int {
      items.count
    }

    func collectionView(_ collectionView: UICollectionView, cellForItemAt indexPath: IndexPath) -> UICollectionViewCell {
      guard let cell = collectionView.dequeueReusableCell(
        withReuseIdentifier: ConnectedToolCell.reuseID,
        for: indexPath
      ) as? ConnectedToolCell else {
        return UICollectionViewCell()
      }

      switch items[indexPath.item] {
      case .connected(let model):
        cell.configureConnected(model)
      case .available(let model):
        cell.configureAvailable(model, isConnecting: connectingSlugs.contains(model.apiSlug)) {
          switch model.connectAction {
          case .connect:
            self.onSelect(.connect(model.apiSlug))
          case .openSettings:
            self.onSelect(.openSettings(model.apiSlug))
          }
        }
      }

      return cell
    }

    func collectionView(_ collectionView: UICollectionView, didSelectItemAt indexPath: IndexPath) {
      switch items[indexPath.item] {
      case .connected(let model):
        if let connectionId = model.connectionId {
          onSelect(.openConnection(connectionId))
        }
      case .available:
        break
      }
    }

    func collectionView(
      _ collectionView: UICollectionView,
      layout collectionViewLayout: UICollectionViewLayout,
      sizeForItemAt indexPath: IndexPath
    ) -> CGSize {
      let availableWidth = collectionView.bounds.width - 12
      let width = floor(availableWidth / 2)
      return CGSize(width: width, height: width)
    }
  }
}

final class ConnectedToolCell: UICollectionViewCell {
  static let reuseID = "ConnectedToolCell"

  private let titleLabel = UILabel()
  private let statusLabel = UILabel()
  private let connectButton = UIButton(type: .system)
  private let iconView = UIImageView()
  private let gradientLayer = CAGradientLayer()
  private var iconTask: URLSessionDataTask?
  private var onConnectTap: (() -> Void)?

  private static let imageCache = NSCache<NSString, UIImage>()

  private static let relativeFormatter: RelativeDateTimeFormatter = {
    let formatter = RelativeDateTimeFormatter()
    formatter.unitsStyle = .short
    return formatter
  }()

  override init(frame: CGRect) {
    super.init(frame: frame)
    setup()
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  override func prepareForReuse() {
    super.prepareForReuse()
    iconTask?.cancel()
    iconTask = nil
    onConnectTap = nil
    connectButton.isHidden = false
    connectButton.isEnabled = true
    connectButton.isUserInteractionEnabled = true
    connectButton.configuration?.image = nil
    connectButton.configuration?.title = "Connect"
    iconView.image = UIImage(systemName: "puzzlepiece.extension")
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    gradientLayer.frame = contentView.bounds
  }

  private func setup() {
    contentView.layer.cornerRadius = 14
    contentView.layer.masksToBounds = true

    gradientLayer.startPoint = CGPoint(x: 0, y: 0)
    gradientLayer.endPoint = CGPoint(x: 1, y: 1)
    contentView.layer.insertSublayer(gradientLayer, at: 0)

    titleLabel.translatesAutoresizingMaskIntoConstraints = false
    titleLabel.font = .preferredFont(forTextStyle: .headline)
    titleLabel.numberOfLines = 2

    statusLabel.translatesAutoresizingMaskIntoConstraints = false
    statusLabel.font = .preferredFont(forTextStyle: .caption1)
    statusLabel.numberOfLines = 2
    statusLabel.textAlignment = .center

    iconView.translatesAutoresizingMaskIntoConstraints = false
    iconView.contentMode = .scaleAspectFit
    iconView.tintColor = .white
    iconView.image = UIImage(systemName: "puzzlepiece.extension")
    iconView.layer.cornerRadius = 8
    iconView.layer.masksToBounds = true

    titleLabel.textAlignment = .center
    connectButton.translatesAutoresizingMaskIntoConstraints = false
    connectButton.configuration = .filled()
    connectButton.configuration?.title = "Connect"
    connectButton.configuration?.cornerStyle = .capsule
    connectButton.addTarget(self, action: #selector(connectTapped), for: .touchUpInside)

    contentView.addSubview(iconView)
    contentView.addSubview(titleLabel)
    contentView.addSubview(statusLabel)
    contentView.addSubview(connectButton)

    NSLayoutConstraint.activate([
      iconView.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 12),
      iconView.centerXAnchor.constraint(equalTo: contentView.centerXAnchor),
      iconView.widthAnchor.constraint(equalToConstant: 32),
      iconView.heightAnchor.constraint(equalToConstant: 32),

      titleLabel.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 12),
      titleLabel.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -12),
      titleLabel.topAnchor.constraint(equalTo: iconView.bottomAnchor, constant: 8),

      statusLabel.leadingAnchor.constraint(equalTo: titleLabel.leadingAnchor),
      statusLabel.trailingAnchor.constraint(equalTo: titleLabel.trailingAnchor),
      statusLabel.topAnchor.constraint(equalTo: titleLabel.bottomAnchor, constant: 10),
      statusLabel.bottomAnchor.constraint(lessThanOrEqualTo: connectButton.topAnchor, constant: -8),
      statusLabel.centerXAnchor.constraint(equalTo: contentView.centerXAnchor),

      connectButton.centerXAnchor.constraint(equalTo: contentView.centerXAnchor),
      connectButton.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -12)
    ])
  }

  func configureConnected(_ model: ConnectedToolCardModel) {
    setGradientColors([UIColor.systemTeal.cgColor, UIColor.systemBlue.cgColor])

    titleLabel.textColor = .white
    statusLabel.textColor = UIColor.white.withAlphaComponent(0.9)
    iconView.tintColor = .white
    titleLabel.text = model.name
    setIcon(urlString: model.iconUrl, fallbackSystemName: "powerplug.fill")

    statusLabel.text = model.statusText

    connectButton.isHidden = false
    connectButton.isEnabled = false
    connectButton.isUserInteractionEnabled = false
    connectButton.configuration?.title = "Connected"
    connectButton.configuration?.image = UIImage(systemName: "checkmark.circle.fill")
    connectButton.configuration?.imagePadding = 6
  }

  func configureAvailable(_ model: ConnectedToolCardModel, isConnecting: Bool, onConnect: @escaping () -> Void) {
    setGradientColors([UIColor.secondarySystemBackground.cgColor, UIColor.tertiarySystemBackground.cgColor])

    titleLabel.textColor = .label
    statusLabel.textColor = model.connectionState == .connectedElsewhere ? .systemOrange : .secondaryLabel
    iconView.tintColor = .secondaryLabel
    titleLabel.text = model.name
    statusLabel.text = model.statusText
    setIcon(urlString: model.iconUrl, fallbackSystemName: "powerplug.fill")

    onConnectTap = onConnect
    connectButton.isHidden = false
    connectButton.isEnabled = !isConnecting
    connectButton.isUserInteractionEnabled = true
    connectButton.configuration?.image = nil
    connectButton.configuration?.title = isConnecting ? "Connecting..." : model.connectButtonTitle
  }

  @objc
  private func connectTapped() {
    onConnectTap?()
  }

  private func setIcon(urlString: String?, fallbackSystemName: String) {
    iconTask?.cancel()
    iconTask = nil
    iconView.backgroundColor = UIColor.white.withAlphaComponent(0.18)
    iconView.image = UIImage(systemName: fallbackSystemName)

    guard
      let urlString,
      let url = URL(string: urlString)
    else {
      return
    }

    let cacheKey = NSString(string: urlString)
    if let cached = Self.imageCache.object(forKey: cacheKey) {
      iconView.backgroundColor = .clear
      iconView.image = cached
      return
    }

    iconTask = URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
      guard
        let self,
        let data,
        let image = UIImage(data: data)
      else {
        return
      }

      DispatchQueue.main.async {
        Self.imageCache.setObject(image, forKey: cacheKey)
        self.iconView.backgroundColor = .clear
        self.iconView.image = image
      }
    }
    iconTask?.resume()
  }

  private func setGradientColors(_ colors: [CGColor]) {
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    gradientLayer.colors = colors
    CATransaction.commit()
  }

}
