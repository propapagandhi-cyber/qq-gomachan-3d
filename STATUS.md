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
3. **音声エンジン刷新＆全パターン聴き比べ機能（`impl/src/sound.js`, `impl/src/audio/`）**
   - Web Audio の MP3 プリロード再生（`AudioBufferSourceNode`）へ移行し、連打時の重なり防止を実装。
   - 設定画面にこれまでに試した全9パターンの聴き比べボタンを配置：
     - Ver.5 雨晴はう 上がり調子（1.42倍・現在 / 1.32倍 / 1.52倍）
     - Ver.4 雨晴はう 平坦1.15倍 / 猫使ビィ 1.15倍 / 小夜/SAYO 1.15倍
     - Ver.3 ずんだもん（あまあま）1.25倍
     - Ver.2 Web Audio 声道フォルマント合成
     - Ver.1 Web Audio 初期サイン波シンセ

### 次回以降の最優先課題（音声改良）
- 目標参照：アニメ『少年アシベ GO!GO!ゴマちゃん』の公式PV「ゴマちゃんがキュ～キュ～言うだけの動画」（https://www.youtube.com/watch?v=uPH3H_WMzLA ）のような、自然で可愛い赤ちゃんアザラシの「キューキュー」声。
- 現状の課題：Web Audio 数学合成も VOICEVOX ベース音声も「機械音っぽさ／アニメのゴマちゃんとの乖離」が解消しきれていない。
- 次回の検討アプローチ候補：
  1. ユーザー自身の声（またはお手元の可愛い音源）をアプリ内で録音・取り込み＋軽くピッチ補正できるマイボイス機能
  2. TTS 以外の自然な音声生成モデルやロイヤリティフリー動物・効果音素材の活用

---

## 2. 起動・テスト方法

```powershell
# 単体テスト（12/12 パス）
node --test "impl/tests/*.test.js"

# ローカル開発サーバー (http://localhost:8788/)
node impl/tests/dev-server.js
```
