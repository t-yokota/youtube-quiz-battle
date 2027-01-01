# YouTube Quiz Battle

YouTubeのクイズ動画を見ながら早押し・解答し、動画出演者との疑似対戦を楽しむ1人用Webアプリ。スマートフォンの縦画面を中心に、PCのキーボード操作にも対応する。

Vue 3・TypeScript・Pinia・Vite・Tailwind CSS v4で構成し、動画再生にはYouTube IFrame APIを使用する。

## 遊び方

[公開アプリ](https://youtube-quiz-battle.pages.dev/)を開き、読み込み後に「はじめる」を押す。途中で閉じた場合は、次に開いたときに「続きから」または「最初から」を選べる。ボタンを押して動画の再生を開始し、出題される問題に早押しで解答する。設定から効果音・シーク許可・ボタンチェック演出・UIテーマを変更できる。ボタンの表示方式（2D／3D）は設定画面やプレイ画面左下のアイコンで切り替えられる。3Dでは丸型／箱型（大ランプ）のタイプを選択し、台座や余白をドラッグして回転できる。3Dが利用できない場合は2Dで表示する。

設定・テーマ選択・横画面警告の表示中は動画を停止する。解答中の制限時間は止まらず、画面を閉じる前に時間切れになる場合がある。

クイズはURLの`?quiz=`で指定する。省略時は`sample`を読み込む。

```text
https://youtube-quiz-battle.pages.dev/?quiz=sample
```

PCではSpaceで早押し、解答欄ではEnterまたは送信ボタンで解答できる。

## 開発環境

Node.jsのバージョンは[mise.toml](mise.toml)で管理する（現在24）。miseを利用する場合は、リポジトリのルートで次を実行する。

```sh
mise install
npm ci
npm run dev
```

mise以外でNode.jsを用意する場合も、同ファイルのバージョンに合わせて`npm ci`以降を実行する。

通常の開発URLは`http://localhost:5173/?quiz=sample`。ポートが使用中の場合は、起動ログに表示されたURLを使う。動画の読み込みにはインターネット接続が必要。

WSL2上の開発画面を同一ネットワークのスマートフォンから確認する場合は、[スマートフォン実機確認手順](docs/local-device-testing.md)を参照する。

## 開発コマンド

| 用途 | コマンド |
|---|---|
| 開発サーバー | `npm run dev` |
| 型チェック | `npm run type-check` |
| テスト | `npm test` |
| 全ソースのカバレッジと全指標80%の下限検査 | `npm run test:coverage` |
| テストを監視実行 | `npm run test:watch` |
| Lint（自動修正あり） | `npm run lint` |
| Lint（検査のみ） | `npm run lint:check` |
| フォーマット（srcを書き換え） | `npm run format` |
| 本番ビルド（型チェックを含む） | `npm run build` |
| ビルド結果のプレビュー | `npm run preview` |
| バンドル分析（stats.htmlを出力） | `npm run analyze` |

テストから未参照のソースも含めてカバレッジを確認する場合:

```sh
npm run test:coverage
```

## クイズデータの追加

`public/data/<quizId>/data.json`を作成する。`quizId`は英小文字・数字・ハイフンからなる1〜64文字の識別子。YouTubeの動画IDはJSON内の`videoId`で別に指定する。

次は[sampleデータ](public/data/sample/data.json)の第1問を使った最小構成の例。`public/data/my-quiz/data.json`に保存すると、`/?quiz=my-quiz`で読み込める。

```json
{
  "videoId": "E5200yjbvj8",
  "settings": {
    "maxAttempts": 3,
    "answerTimeLimit": 10
  },
  "questions": [
    {
      "questionNumber": 1,
      "answers": ["あまおう"],
      "startTime": 4.01,
      "revealTime": 18.78,
      "endTime": 20.3
    }
  ]
}
```

- 時刻は動画先頭からの秒数で、`startTime < revealTime < endTime`とする
- 問題は時刻順に並べ、前問の`endTime`が次問の`startTime`を超えないようにする
- `questionNumber`を指定する場合は1から始まる配列順の連番とする
- `answers`には1つ以上の空でない正解文字列を指定する。表記違いの正解も追加できる
- `answerTimeLimit`は正の整数（秒）。`maxAttempts`には解答可能回数を指定する
- `othersAnsweringPeriods`を指定する場合は、出題開始から正解発表までの区間内に、重複しない時刻順の期間を並べる

シーク許可・解答後の正解発表へのジャンプ・解答中の動画非表示等の設定例はsampleデータと[詳細設計](docs/design.md#sample-quiz-data)を参照する。シークとボタンチェックは、保存済みのユーザー設定がデータの既定値より優先される。

### sampleの公開とデバッグ

`public/data/sample/data.json`はGit管理し、main・developの両方で公開する。URLで`?quiz=`を省略した場合もsampleを使用する。

| 公開先 | sample | デバッグ機能 |
| --- | --- | --- |
| main（本番） | 公開 | 無効 |
| develop（HTTPS検証用） | 公開 | データの`settings.debug: true`の場合に有効 |

デバッグはデータ側の指定に加え、ローカル開発（`import.meta.env.DEV`）またはビルド時の`VITE_ENABLE_QUIZ_DEBUG=true`が必要。Actionsはdevelopにだけ設定し、main・PRでは無効にする。ローカル開発（`npm run dev`）はデータのdebug指定を有効にし、環境変数未指定の通常ビルドは無効。sampleの問題・解答データは公開対象であり、このフラグはデータの公開範囲を変更しない。

## デプロイとドキュメント

公開パスは`/`。GitHub ActionsでLint・型チェック・カバレッジ付きテスト・ビルドを実行し、成功した`dist/`をCloudflare PagesへDirect Uploadする。mainは本番、developは[HTTPS検証用](https://develop.youtube-quiz-battle.pages.dev/)へ公開する。操作手順は[デプロイ手順](docs/deployment.md)を参照する。

- [タスクと計画の窓口](docs/tasks.md)
- [要件定義](docs/requirements.md) / [詳細設計](docs/design.md)
- [全体レビューとリファクタリング計画案](docs/project-review-and-refactoring-plan.md)
