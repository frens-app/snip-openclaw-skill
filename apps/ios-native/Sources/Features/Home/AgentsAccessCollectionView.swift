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

    gradientLayer.colors = [UIColor.systemTeal.cgColor, UIColor.systemBlue.cgColor]
    gradientLayer.startPoint = CGPoint(x: 0, y: 0)
    gradientLayer.endPoint = CGPoint(x: 1, y: 1)
    contentView.layer.insertSublayer(gradientLayer, at: 0)

    plusIcon.translatesAutoresizingMaskIntoConstraints = false
    plusIcon.tintColor = .white
    plusIcon.contentMode = .scaleAspectFit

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

    NSLayoutConstraint.activate([
      stack.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 12),
      stack.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -12),
      stack.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 12),

      plusIcon.centerXAnchor.constraint(equalTo: contentView.centerXAnchor),
      plusIcon.centerYAnchor.constraint(equalTo: contentView.centerYAnchor, constant: -10),
      plusIcon.widthAnchor.constraint(equalToConstant: 30),
      plusIcon.heightAnchor.constraint(equalToConstant: 30)
    ])
  }

  func configureCreate() {
    gradientLayer.colors = [UIColor.systemTeal.cgColor, UIColor.systemBlue.cgColor]
    plusIcon.isHidden = false

    titleLabel.text = "Create"
    titleLabel.textAlignment = .center
    titleLabel.translatesAutoresizingMaskIntoConstraints = false

    connectedTitle.text = nil
    connectedValue.text = nil
    lastUsedTitle.text = nil
    lastUsedValue.text = nil
  }

  func configureToken(_ model: AgentPermissionCardModel) {
    gradientLayer.colors = tokenGradient(for: model.id)
    plusIcon.isHidden = true

    titleLabel.text = model.agentName
    titleLabel.textAlignment = .left

    connectedTitle.text = "Connected"
    connectedValue.text = Self.relativeFormatter.localizedString(for: model.connectedAt, relativeTo: Date())
    lastUsedTitle.text = "Last used"
    lastUsedValue.text = model.lastUsedAt.map { Self.relativeFormatter.localizedString(for: $0, relativeTo: Date()) } ?? "Never"
  }

  private func tokenGradient(for id: String) -> [CGColor] {
    let palette: [[UIColor]] = [
      [UIColor(red: 0.18, green: 0.45, blue: 0.95, alpha: 1), UIColor(red: 0.12, green: 0.78, blue: 0.72, alpha: 1)],
      [UIColor(red: 0.98, green: 0.54, blue: 0.18, alpha: 1), UIColor(red: 0.91, green: 0.19, blue: 0.42, alpha: 1)],
      [UIColor(red: 0.24, green: 0.72, blue: 0.33, alpha: 1), UIColor(red: 0.03, green: 0.50, blue: 0.47, alpha: 1)],
      [UIColor(red: 0.56, green: 0.35, blue: 0.95, alpha: 1), UIColor(red: 0.20, green: 0.24, blue: 0.90, alpha: 1)]
    ]

    let index = abs(id.hashValue) % palette.count
    return palette[index].map(\.cgColor)
  }
}
