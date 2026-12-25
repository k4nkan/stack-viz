# stack.yaml reference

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

More examples: [examples/yaml/](../examples/yaml/) and their output in [examples/png/](../examples/png/).

## nodes (required)

| Key           | Required | Description                                                                                                                                                   |
| ------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`          | ✓        | Referenced by edges and groups                                                                                                                                |
| `label`       | ✓        | Display name                                                                                                                                                  |
| `col` / `row` |          | Grid position, top-left is `0, 0`. Default `0`                                                                                                                |
| `icon`        |          | `go` uses [skillicons.dev](https://skillicons.dev). `set:name` (e.g. `logos:slack-icon`) uses [Iconify](https://icon-sets.iconify.design). `none` for no icon |
| `group`       |          | `id` of the node's group                                                                                                                                      |

Ungrouped nodes in column `0` are drawn dark as entry points.

Without `icon`, people and devices get a guessed icon from their label, e.g. guest, admin, users, phone, host PC, camera (English or Japanese).

## groups

| Key     | Description                    |
| ------- | ------------------------------ |
| `id`    | Referenced by a node's `group` |
| `label` | Name shown at the top left     |

Members are enclosed in a dashed border.

## edges

| Key           | Description                             |
| ------------- | --------------------------------------- |
| `from` / `to` | Node `id`s                              |
| `both`        | `true` for a two-way arrow              |
| `label`       | Short text, e.g. `HTTPS` or `WebSocket` |

## Tips

- Lay out data flow left to right. Right-to-left arrows work too.
- Arrows run through the gaps between nodes and route around nodes in the way.
- Keep a group's nodes adjacent, or the group is drawn as separate borders.
- For icons missing from skillicons.dev (Slack, Chrome, ...), use Iconify. The `logos:` set has color logos.

## YAML limits

The parser is minimal and supports only these item forms. Anchors, multi-line strings and trailing comments are not supported.

```yaml
# flow
- { id: api, label: API }

# block
- id: api
  label: API
```

## URL parameters

| Parameter | Default      | Description           |
| --------- | ------------ | --------------------- |
| `repo`    | (required)   | `owner/name`          |
| `branch`  | `main`       | Branch with the file  |
| `path`    | `stack.yaml` | File path in the repo |

Errors, such as a missing `stack.yaml`, are rendered as a red card that shows the cause.

GitHub caches images, so updates can take a few minutes to show.
