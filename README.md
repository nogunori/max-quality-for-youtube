# Max Quality for YouTube

YouTube の再生画質を「自動」ではなく、常に利用可能な最高画質（または指定した上限）へ自動で切り替える Chrome 拡張機能（Manifest V3）です。

Always play YouTube videos at the highest available quality (or your chosen cap) instead of "Auto".

> YouTube は Google LLC の商標です。本拡張機能は Google / YouTube とは無関係の非公式ツールです。  
> YouTube is a trademark of Google LLC. This is an unofficial extension, not affiliated with Google or YouTube.

## 特徴 / Features

- **最小権限・外部通信ゼロ**: 権限は `storage` のみ、動作対象は `https://www.youtube.com/*` のみ。データ収集・トラッキングなし。
- **メインワールド実行 (`"world": "MAIN"`)**: `#movie_player` の `setPlaybackQualityRange()` / `getAvailableQualityLevels()` を呼び出して画質を設定。
- **SPA 遷移対応**: `yt-navigate-finish` / `yt-page-data-updated` / プレイヤー状態変化を監視。
- **手動変更を尊重**: 同じ動画で初回適用後は追従しないため、手動で画質を下げても戻されません（別動画へ移ると再適用）。
- **広告への配慮**: `.ad-showing` / `.ad-interrupting` 中は待機し、本編に切り替わってから適用。
- **オプション設定（ツールバーアイコンから）**:
  - 自動高画質の有効 / 無効（デフォルト: ON）
  - 画質の上限（上限なし / 4K / 1440p / 1080p / 720p。デフォルト: 上限なし）
  - Shorts を対象にするか（デフォルト: OFF）
- **状態が分かるツールバーアイコン**: 動画本編を再生中のときだけカラー、それ以外（一時停止・広告・動画以外のページ・OFF・他サイト）はグレー。

## インストール（開発版）/ Install (unpacked)

1. このリポジトリを clone または ZIP でダウンロードして展開する。
2. Chrome で `chrome://extensions/` を開き、右上の **デベロッパーモード** をオンにする。
3. **「パッケージ化されていない拡張機能を読み込む」** から、このリポジトリのフォルダを選択する。
4. ツールバーのパズルアイコンから **Max Quality for YouTube** をピン留めすると、設定を素早く変更できます。

## ファイル構成 / Structure

| ファイル | 役割 |
|---|---|
| `manifest.json` | 拡張機能設定（MV3、`ISOLATED` / `MAIN` の2スクリプト構成） |
| `background.js` | Service Worker。再生状態に応じてタブ単位でアイコン（カラー / グレー）を切替 |
| `bridge.js` | `chrome.storage.local` の設定を `MAIN` ワールドへ橋渡しし、再生状態を `background.js` へ中継 |
| `content.js` | プレイヤーへの画質設定ロジック本体と、再生アクティブ状態の判定 |
| `popup.html` / `popup.js` | 設定ポップアップ UI |
| `icons/` | カラー版（`icon-color-*.png`）とグレー版（`icon-gray-*.png`）のアイコン |
| `docs/` | GitHub Pages（プライバシーポリシー） |

## パッケージ作成 / Packaging

```bash
zip -X -r max-quality-for-youtube.zip \
  manifest.json background.js bridge.js content.js popup.html popup.js icons \
  -x '*.DS_Store'
```

## プライバシーポリシー / Privacy Policy

https://nogunori.github.io/max-quality-for-youtube/privacy-policy.html

## ライセンス / License

[MIT](LICENSE) © 2026 nogunori
