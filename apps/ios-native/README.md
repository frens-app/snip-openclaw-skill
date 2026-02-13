# Snip Native iOS

Native iOS app for Snip using SwiftUI.

## Requirements

- Xcode 16+
- iOS 17.0+
- [XcodeGen](https://github.com/yonaskolb/XcodeGen)

## Setup

1. Generate project:
   ```bash
   xcodegen generate --spec project.yml
   ```
2. Open `SnipNative.xcodeproj`.
3. Update `Config/Debug.xcconfig` and `Config/Release.xcconfig`.
4. Build and run.

## Config values

- `API_BASE_URL`
- `GOOGLE_IOS_CLIENT_ID`
- `GOOGLE_SERVER_CLIENT_ID`
- `GOOGLE_REVERSED_CLIENT_ID`
