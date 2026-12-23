// 設定オブジェクト → 構成図 SVG 文字列
//
// レイアウトはグリッド: 各ノードの col / row から位置が決まる。
//
//   ┌──────────────────────────────────────────┐
//   │ PADDING                                  │
//   │   Title                                  │  ← TITLE_HEIGHT
//   │   ┌──────┐  GAP_X  ┌──────┐              │
//   │   │ node │ ──────▶ │ node │              │  ← NODE_HEIGHT
//   │   └──────┘         └──────┘              │
//   │      GAP_Y                               │
//   │   ┌──────┐                               │
//   │   │ node │                               │
//   │   └──────┘                               │
//   └──────────────────────────────────────────┘

const NODE_WIDTH = 150;
const NODE_HEIGHT = 96;
const GAP_X = 84;
const GAP_Y = 52;
const PADDING = 44;
const TITLE_HEIGHT = 40;

const ICON_SIZE = 52;
const ICON_TOP = 12;
const ICON_LABEL_BASELINE = 84; // アイコンありの場合、ラベルはノード下部

const GROUP_INSET = 18;        // グループ枠とノードの間隔
const GROUP_LABEL_SPACE = 16;  // グループ枠上部のラベル分の余白

const EDGE_GAP = 8; // 矢印の端とノードの間隔

const COLOR = {
  background: '#ffffff',
  text: '#111827',
  ink: '#1e3a5f',      // ノード枠・グループ枠
  edge: '#7d8aa0',
  darkFill: '#16283f', // 左端の入口ノード
  darkText: '#ffffff',
};

/**
 * @param {object} cfg   parseYaml() の結果
 * @param {Record<string, string>} icons  { アイコンID: base64 SVG }。無いものは文字だけで描く
 */
export function renderSvg(cfg, icons = {}) {
  const nodes = cfg.nodes || [];
  const nodeById = Object.fromEntries(nodes.map(n => [n.id, n]));

  const cols = Math.max(...nodes.map(colOf)) + 1;
  const rows = Math.max(...nodes.map(rowOf)) + 1;
  const width = PADDING * 2 + cols * NODE_WIDTH + (cols - 1) * GAP_X;
  const height = PADDING * 2 + TITLE_HEIGHT + rows * NODE_HEIGHT + (rows - 1) * GAP_Y;

  // 描画順 = 重なり順（後ろほど手前）
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="sans-serif">`,
    `<rect width="${width}" height="${height}" rx="20" fill="${COLOR.background}"/>`,
    `<text x="${PADDING}" y="${PADDING + 6}" fill="${COLOR.text}" font-size="20" font-weight="700">${esc(cfg.title || '')}</text>`,
    ...(cfg.groups || []).flatMap(g => renderGroup(g, nodes)),
    ...(cfg.edges || []).flatMap(e => renderEdge(nodeById[e.from], nodeById[e.to], e.both)),
    ...nodes.flatMap(n => renderNode(n, icons[n.icon])),
    `<defs><marker id="a" markerWidth="7" markerHeight="7" refX="5.5" refY="3.5" orient="auto-start-reverse"><path d="M0 0 L7 3.5 L0 7 z" fill="${COLOR.edge}"/></marker></defs></svg>`,
  ].join('\n');
}

// 所属ノードをすべて囲む破線の枠
function renderGroup(group, nodes) {
  const members = nodes.filter(n => n.group === group.id);
  if (!members.length) return [];

  const xs = members.map(n => nodeTopLeft(n).x);
  const ys = members.map(n => nodeTopLeft(n).y);
  const left = Math.min(...xs) - GROUP_INSET;
  const top = Math.min(...ys) - GROUP_INSET - GROUP_LABEL_SPACE;
  const right = Math.max(...xs) + NODE_WIDTH + GROUP_INSET;
  const bottom = Math.max(...ys) + NODE_HEIGHT + GROUP_INSET;

  return [
    `<rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" rx="10" fill="none" stroke="${COLOR.ink}" stroke-dasharray="5 4"/>`,
    `<text x="${left + 10}" y="${top + 20}" fill="${COLOR.ink}" font-size="14" font-weight="700">${esc(group.label)}</text>`,
  ];
}

// from → to の矢印。位置関係でどの辺から出すか決める:
//   to が右の列にある → from の右辺から to の左辺へ
//   to が上の行にある → from の上辺から to の下辺へ
//   それ以外          → from の下辺から to の上辺へ
// 縦横どちらもずれていれば、中間点で折れるカギ線にする。
function renderEdge(from, to, both) {
  if (!from || !to) return [];

  const a = nodeTopLeft(from);
  const b = nodeTopLeft(to);
  let x1, y1, x2, y2;

  if (colOf(to) > colOf(from)) {
    x1 = a.x + NODE_WIDTH + EDGE_GAP;  y1 = a.y + NODE_HEIGHT / 2;
    x2 = b.x - EDGE_GAP;               y2 = b.y + NODE_HEIGHT / 2;
  } else if (rowOf(to) < rowOf(from)) {
    x1 = a.x + NODE_WIDTH / 2;         y1 = a.y - EDGE_GAP;
    x2 = b.x + NODE_WIDTH / 2;         y2 = b.y + NODE_HEIGHT + EDGE_GAP;
  } else {
    x1 = a.x + NODE_WIDTH / 2;         y1 = a.y + NODE_HEIGHT + EDGE_GAP;
    x2 = b.x + NODE_WIDTH / 2;         y2 = b.y - EDGE_GAP;
  }

  const path = (x1 !== x2 && y1 !== y2)
    ? `M${x1} ${y1} H${(x1 + x2) / 2} V${y2} H${x2}`
    : `M${x1} ${y1} L${x2} ${y2}`;
  const startMarker = both ? ' marker-start="url(#a)"' : '';

  return [
    `<path d="${path}" fill="none" stroke="${COLOR.edge}" stroke-width="1.2" marker-end="url(#a)"${startMarker}/>`,
  ];
}

// ノードの箱 + アイコン + ラベル
// グループに属さない左端のノードは「入口」として濃い色で塗る。
function renderNode(node, iconBase64) {
  const { x, y } = nodeTopLeft(node);
  const isEntry = !node.group && colOf(node) === 0;
  const fill = isEntry ? COLOR.darkFill : COLOR.background;
  const textColor = isEntry ? COLOR.darkText : COLOR.text;
  const centerX = x + NODE_WIDTH / 2;

  const out = [
    `<rect x="${x}" y="${y}" width="${NODE_WIDTH}" height="${NODE_HEIGHT}" rx="8" fill="${fill}" stroke="${COLOR.ink}" stroke-width="1.6"/>`,
  ];

  if (node.icon && iconBase64) {
    out.push(
      `<image x="${centerX - ICON_SIZE / 2}" y="${y + ICON_TOP}" width="${ICON_SIZE}" height="${ICON_SIZE}" href="data:image/svg+xml;base64,${iconBase64}"/>`,
      `<text x="${centerX}" y="${y + ICON_LABEL_BASELINE}" fill="${textColor}" font-size="13" font-weight="600" text-anchor="middle">${esc(node.label)}</text>`,
    );
  } else {
    out.push(
      `<text x="${centerX}" y="${y + NODE_HEIGHT / 2 + 5}" fill="${textColor}" font-size="14" font-weight="600" text-anchor="middle">${esc(node.label)}</text>`,
    );
  }
  return out;
}

/** READMEで原因が見えるよう、エラーも画像として返す */
export function renderErrorSvg(message) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="96" viewBox="0 0 640 96" font-family="sans-serif">`
    + `<rect width="640" height="96" rx="12" fill="#fef2f2" stroke="#fca5a5"/>`
    + `<text x="24" y="42" fill="#991b1b" font-size="16" font-weight="700">stack-viz error</text>`
    + `<text x="24" y="68" fill="#7f1d1d" font-size="13">${esc(message)}</text></svg>`;
}

// ---------- helpers ----------

function colOf(node) { return node.col || 0; }
function rowOf(node) { return node.row || 0; }

function nodeTopLeft(node) {
  return {
    x: PADDING + colOf(node) * (NODE_WIDTH + GAP_X),
    y: PADDING + TITLE_HEIGHT + rowOf(node) * (NODE_HEIGHT + GAP_Y),
  };
}

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
