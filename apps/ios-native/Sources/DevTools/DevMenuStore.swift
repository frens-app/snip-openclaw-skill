import Foundation

@MainActor
final class DevMenuStore: ObservableObject {
  @Published var isPresented = false
  @Published private(set) var isRunning = false
  @Published private(set) var lastResult: DevMenuResult?
  @Published private(set) var lastError: String?

  private var executor: DevMenuExecuting?

  init(executor: DevMenuExecuting? = nil) {
    self.executor = executor
  }

  func setExecutor(_ executor: DevMenuExecuting) {
    self.executor = executor
  }

  func present() {
    isPresented = true
  }

  func dismiss() {
    isPresented = false
  }

  func run(_ action: DevMenuAction) async {
    guard let executor else {
      lastError = "Developer menu is not configured."
      return
    }

    isRunning = true
    lastError = nil

    do {
      let result = try await executor.execute(action)
      lastResult = result
    } catch {
      lastResult = nil
      lastError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }

    isRunning = false
  }
}
