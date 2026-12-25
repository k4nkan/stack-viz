# stack-viz

Turns a `stack.yaml` in your repo into an architecture diagram for your README.

![Architecture](https://stack-viz.kanta-y-0126.workers.dev/api/card?repo=k4nkan/stack-viz)

It shows what connects to what, not just which tools you use. Push a new `stack.yaml` and the diagram updates. You don't commit any images.

## Usage

Add `stack.yaml` to your repo root:

```yaml
groups:
  - { id: backend, label: Backend }
nodes:
  - { id: client, label: Client, col: 0, row: 1 }
  - { id: api, label: API, col: 1, row: 1, icon: fastapi, group: backend }
  - { id: db, label: PostgreSQL, col: 2, row: 1, icon: postgres }
edges:
  - { from: client, to: api, label: HTTPS }
  - { from: api, to: db }
```

Embed the image, pointing to your Worker ([deploy one](docs/deploy.md)):

```markdown
![Architecture](https://stack-viz.<your-subdomain>.workers.dev/api/card?repo=owner/name)
```

## Docs

- [stack.yaml reference](docs/stack-yaml.md): nodes, groups, edges, icons, URL parameters
- [Deploy](docs/deploy.md): run your own Worker on Cloudflare
- [Development](docs/development.md): local rendering, examples, code layout
