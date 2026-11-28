# STATUS — さわれる！QQゴマちゃん 3D

## 1. 現在の公開・完成状況

- **GitHub リポジトリ**: https://github.com/propapagandhi-cyber/qq-gomachan-3d （`main` ブランチ運用）
- **GitHub Pages 公開 URL**: https://propapagandhi-cyber.github.io/qq-gomachan-3d/
- **自動デプロイ**: `.github/workflows/pages.yml`（`build` で単体テスト＆アップロード、`deploy` で公開する2ジョブ分離構成）
- **スマホ実機確認**: 動作確認済み（3D表示・なでなで・ごはん・設定モーダル動作OK）

### 今回セッションで追加・改修した内容
1. **GitHub 公開＆自動デプロイ整備**
   - ローカルブランチを `main` に統一し、`propapagandhi-cyber/qq-gomachan-3d` へ公開。
   - Pages ワークフローのアーティファクト反映競合エラーを修正（`build` / `deploy` 分離）。
2. **データ消失対策＆バックアップ復元（`impl/src/storage.js`）**
   - `localStorage` ＋ `IndexedDB` への自動二重保存と自動復旧。
   - `navigator.storage.persist()` による永続ストレージ保護リクエスト。
   - 設定モーダルに「引き継ぎコード（`GOMA1:...`）コピー／復元」および「JSONファイル保存／復元」を追加。
3. **音声エンジン刷新＆ゴマちゃん実音声 Ver.7 組み込み（`impl/src/sound.js`, `impl/src/audio/`）**
   - Web Audio の MP3 プリロード再生（`AudioBufferSourceNode`）で連打時の重なりを防止。
   - ユーザー提供のゴマちゃん実音声（`ゴマちゃん.wav`）から12パターンのクリーンな鳴き声を切り出し・音量正規化して配置（`impl/src/audio/*.mp3`）。
   - 部位・シーン別の自動バリエーション切替（`pickClipForCryType`）を実装し、あたま・ほっぺ・おなか・せなか・アイドル鳴きで自然な変化がつくように対応。
   - これまでの旧音声ファイル（Ver.3〜Ver.5 の `sample_*.mp3`）は `impl/src/audio/legacy/` へ分離して保持（設定画面の聴き比べ用としてのみ参照可能）。

### 次回以降のタスクメモ
- 実機（スマホ）で Ver.7 の12パターンを触って聴き比べ、どの鳴き声をどの部位・シーンに採用するか最終決定・微調整する。
- 不要になった旧音声（`impl/src/audio/legacy/`）や聴き比べUIを将来的に整理するか判断する。

---

## 2. 起動・テスト方法

```powershell
# 単体テスト（12/12 パス）
node --test "impl/tests/*.test.js"

# ローカル開発サーバー (http://localhost:8788/)
node impl/tests/dev-server.js
```
