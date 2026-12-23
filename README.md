# stack-viz

リポジトリ直下の `stack.yaml` で構成を宣言すると、構成図SVGが返ってくるやつ。
skillicons等が「アイコンの羅列」なのに対して、ノード・グループ・矢印で
**構成の関係**を見せるのが狙い。個人利用前提で、各自セルフホストする形。

![Architecture](https://stack-viz.kanta-y-0126.workers.dev/api/card?repo=k4nkan/stack-viz)


## 仕組み

```
README.md ──画像URL──▶ 自分のCloudflare Worker ──fetch──▶ raw.githubusercontent.com/<repo>/main/stack.yaml
                              │
                              └─ stack.yaml をパースしてSVG生成（アイコンはskillicons.devから取得しbase64埋め込み）
```

`stack.yaml` を直してpushすれば、次にREADMEを開いたときに図が追従する。
画像ファイルのコミットは不要。GitHubのcamoキャッシュで反映が数分遅れることがある。

## stack.yaml の書き方

```yaml
title: kanta.it.com
groups:
  - {id: backend, label: Backend}
nodes:
  - {id: client, label: Client, col: 0, row: 1}
  - {id: gateway, label: Gateway, icon: nginx, col: 1, row: 1, group: backend}
  - {id: api, label: API, icon: fastapi, col: 2, row: 1, group: backend}
  - {id: auth, label: Auth, icon: go, col: 2, row: 0, group: backend}
  - {id: db, label: PostgreSQL, icon: postgres, col: 3, row: 1}
  - {id: cache, label: Redis, icon: redis, col: 3, row: 0}
edges:
  - {from: client, to: gateway}
  - {from: gateway, to: api}
  - {from: api, to: auth, both: true}
  - {from: api, to: db}
  - {from: api, to: cache, both: true}
```

- `nodes`: `col` / `row` のグリッド配置。`icon` は [skillicons.dev](https://skillicons.dev) のID
- `groups`: 破線枠で囲む。ノード側に `group: <id>` を書く
- `edges`: `from` → `to` の矢印。`both: true` で双方向
- YAMLパーサは外部依存なしの簡易実装（フロー形式マップとブロック形式に対応。
  アンカーや複数行文字列は非対応）

## デプロイ（Cloudflare Workers）

前提: Cloudflareアカウント（無料枠で十分）と Node.js。

```sh
npm install -g wrangler   # または npx wrangler
wrangler login
wrangler deploy           # このディレクトリで実行。wrangler.toml 参照
```

デプロイされると `https://stack-viz.<your-subdomain>.workers.dev` が発行される。
独自ドメインを使いたい場合はCloudflareダッシュボードの
Workers → stack-viz → Settings → Domains & Routes からカスタムドメインを追加。

ローカル確認は `wrangler dev` で `http://localhost:8787/api/card?repo=owner/name`。

## READMEへの貼り方

対象リポジトリのREADMEに1行貼るだけ。

```markdown
## Architecture

![Architecture](https://stack-viz.<your-subdomain>.workers.dev/api/card?repo=owner/name)
```

パラメータ:

| パラメータ | 既定値 | 説明 |
|---|---|---|
| `repo` | （必須） | `owner/name` |
| `branch` | `main` | stack.yamlのあるブランチ |
| `path` | `stack.yaml` | リポジトリ内のパス |

エラー時（repo形式不正・stack.yamlが無い等）は、壊れた画像アイコンではなく
原因を書いたエラーカードSVGを返すので、README上でそのまま気づける。

## ファイル

- `worker.js` — Worker本体（YAMLパーサ＋SVG描画＋アイコン取得、外部依存なし）
- `wrangler.toml` — デプロイ設定
- `stack.yaml` — サンプル構成
- `render.py` — 同じ描画のPython版（手元で `python3 render.py` → `stack.svg`）
- `sample-worker.svg` / `sample-worker.png` — Worker描画関数のローカル生成サンプル
