import SwiftUI

struct DevMenuView: View {
  @ObservedObject var store: DevMenuStore

  var body: some View {
    NavigationStack {
      List {
        if let result = store.lastResult {
          Section("Last Result") {
            VStack(alignment: .leading, spacing: 6) {
              Text(result.title)
                .font(.headline)
              Text(result.message)
                .font(.footnote)
                .foregroundStyle(.secondary)
                .textSelection(.enabled)
            }
            .padding(.vertical, 4)
          }
        }

        if let lastError = store.lastError {
          Section("Last Error") {
            Text(lastError)
              .font(.footnote)
              .foregroundStyle(.red)
              .textSelection(.enabled)
          }
        }

        Section("Actions") {
          ForEach(DevMenuAction.allCases) { action in
            Button {
              Task { await store.run(action) }
            } label: {
              HStack(spacing: 10) {
                Image(systemName: action.systemImage)
                  .frame(width: 20)
                  .foregroundStyle(.secondary)
                VStack(alignment: .leading, spacing: 3) {
                  Text(action.title)
                    .foregroundStyle(.primary)
                  Text(action.subtitle)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                }
                Spacer()
                if store.isRunning {
                  ProgressView()
                    .controlSize(.small)
                }
              }
            }
            .disabled(store.isRunning)
          }
        }

        Section("Testing") {
          NavigationLink {
            AppleRemindersTestingView()
          } label: {
            HStack(spacing: 10) {
              Image(systemName: "checklist")
                .frame(width: 20)
                .foregroundStyle(.secondary)
              VStack(alignment: .leading, spacing: 3) {
                Text("Apple Reminders Testing")
                  .foregroundStyle(.primary)
                Text("Permissions + create/retrieve reminder endpoints")
                  .font(.caption)
                  .foregroundStyle(.secondary)
              }
            }
          }
        }
      }
      .navigationTitle("Developer Menu")
      .toolbar {
        ToolbarItem(placement: .topBarLeading) {
          Button("Done") { store.dismiss() }
        }
      }
    }
  }
}
