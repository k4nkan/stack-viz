# stack-viz

`stack.yaml` に構成を書くと、README に貼れる構成図を返してくれる Cloudflare Worker。

![Architecture](https://stack-viz.kanta-y-0126.workers.dev/api/card?repo=k4nkan/stack-viz)

使ってる技術をアイコンで並べるだけでなく、**何がどこにつながっているか**まで見せられる。
`stack.yaml` を更新して push するだけで図も変わるので、画像をコミットしなくていい。

## 使い方

### 1. Worker をデプロイする

Cloudflare アカウント（無料枠で十分）と Node.js があればいい。

```sh
npx wrangler login
npx wrangler deploy
```

`https://stack-viz.<your-subdomain>.workers.dev` が発行される。

### 2. リポジトリに `stack.yaml` を置く

図にしたいリポジトリの直下に置く。

```yaml
groups:
  - { id: backend, label: Backend }
nodes:
  - { id: client, label: Client, col: 0, row: 1 }
  - { id: gateway, label: Gateway, col: 1, row: 1, icon: nginx, group: backend }
  - { id: api, label: API, col: 2, row: 1, icon: fastapi, group: backend }
  - { id: auth, label: Auth, col: 2, row: 0, icon: go, group: backend }
  - { id: db, label: PostgreSQL, col: 3, row: 1, icon: postgres }
  - { id: cache, label: Redis, col: 3, row: 0, icon: redis }
edges:
  - { from: client, to: gateway }
  - { from: gateway, to: api }
  - { from: api, to: auth, both: true }
  - { from: api, to: db }
  - { from: api, to: cache, both: true }
```

### 3. README に画像を貼る

```markdown
![Architecture](https://stack-viz.<your-subdomain>.workers.dev/api/card?repo=owner/name)
```

反映は GitHub の画像キャッシュの都合で数分遅れることがある。

## stack.yaml の書き方

### nodes（必須）

| キー          | 必須 | 説明                                                                                                                                                                                                     |
| ------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | ✓    | 矢印やグループから参照するための ID                                                                                                                                                                      |
| `label`       | ✓    | 表示名                                                                                                                                                                                                   |
| `col` / `row` |      | グリッド上の位置（左上が `0, 0`）。省略時は `0`                                                                                                                                                          |
| `icon`        |      | アイコン。`go` のように書くと [skillicons.dev](https://skillicons.dev)、`logos:slack-icon` のように `セット名:名前` で書くと [Iconify](https://icon-sets.iconify.design) から取る。`none` でアイコンなし |
| `group`       |      | 所属するグループの `id`                                                                                                                                                                                  |

グループに属さない左端（`col: 0`）のノードは、入口として濃い色で描かれる。

`icon` を書かなければ、ラベルが人や端末のときはそれらしいアイコンが付く。
「ゲスト」「Admin」「参加者」「ユーザー」「スマホ」「ホストPC」「カメラ」など（日本語・英語どちらでも）。

### groups

| キー    | 説明                             |
| ------- | -------------------------------- |
| `id`    | ノードの `group` から参照する ID |
| `label` | 枠の左上に出る名前               |

所属ノードをまとめて破線で囲む。

### edges

| キー          | 説明                                              |
| ------------- | ------------------------------------------------- |
| `from` / `to` | 矢印の始点・終点のノード `id`                     |
| `both`        | `true` で両方向の矢印                             |
| `label`       | 矢印に添える短い説明（`HTTPS`、`WebSocket` など） |

### 配置のコツ

- データの流れが左から右になるように `col` を振ると読みやすい。右から左への矢印も描ける
- 矢印はノードの間の隙間を通る。間にノードがあれば自動で迂回する
- 同じグループのノードは隣り合わせに置く。離れていると、グループの枠が分かれて描かれる
- skillicons.dev にないアイコン（Slack・Chrome など）は Iconify で探す。`logos:` のセットがカラーのロゴで見た目が揃う

### YAML の制限

外部ライブラリなしの簡易パーサなので、使えるのは次の2つの書き方だけ。
アンカー・複数行文字列・行末コメントは使えない。

```yaml
# 1行で書く
- { id: api, label: API }

# 複数行で書く
- id: api
  label: API
```

## URL パラメータ

| パラメータ | 既定値       | 説明                        |
| ---------- | ------------ | --------------------------- |
| `repo`     | （必須）     | `owner/name`                |
| `branch`   | `main`       | `stack.yaml` があるブランチ |
| `path`     | `stack.yaml` | リポジトリ内のファイルパス  |

`stack.yaml` が見つからないなどのエラー時は、原因を書いた赤いカードが表示される。

## 開発

```sh
npx wrangler dev                 # http://localhost:8787/api/card?repo=owner/name
node scripts/render.mjs          # 手元の stack.yaml → stack.svg
node scripts/render.mjs examples/yaml/komet.yaml komet.svg  # 複雑な構成の例
sh scripts/examples.sh           # examples/yaml/*.yaml → examples/png/*.png（Chrome を使う）
```

独自ドメインを使う場合は、Cloudflare ダッシュボードの
Workers → stack-viz → Settings → Domains & Routes から追加する。

### 仕組み

```
README の画像 ──▶ Worker ──▶ GitHub から stack.yaml を取得
                    │
                    ├─▶ skillicons.dev / Iconify からアイコンを取得
                    │
                    └─▶ SVG を組み立てて返す（5分キャッシュ）
```

| ファイル              | 役割                                               |
| --------------------- | -------------------------------------------------- |
| `src/index.js`        | リクエスト処理（パラメータ検証・取得・エラー応答） |
| `src/yaml.js`         | 簡易 YAML パーサ                                   |
| `src/render.js`       | SVG の描画（レイアウト定数はファイル先頭）         |
| `src/icons.js`        | アイコンの取得                                     |
| `scripts/render.mjs`  | ローカルで SVG を書き出すスクリプト                |
| `scripts/examples.sh` | 例の PNG を作り直すスクリプト                      |
| `examples/yaml/`      | 複雑な構成の例                                     |
| `examples/png/`       | その描画結果（見た目の確認用）                     |
