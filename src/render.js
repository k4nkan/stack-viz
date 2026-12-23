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
//
// 矢印はノードの間の「隙間」（列の間・行の間）だけを通る。
// 隙間にはノードが置かれないので、矢印がノードを突き抜けることはない。

const NODE_WIDTH = 150;
const NODE_HEIGHT = 96;
const GAP_X = 84;
const GAP_Y = 52;
const PADDING = 44;
const TITLE_HEIGHT = 40;

const ICON_SIZE = 52;
const ICON_TOP = 12;
const ICON_LABEL_BASELINE = 84; // アイコンありの場合、ラベルはノード下部
const ICON_TILE_INSET = 9;      // skillicons 以外のアイコンを置くタイルの余白

const GROUP_INSET = 18;        // グループ枠とノードの間隔
const GROUP_LABEL_SPACE = 16;  // グループ枠上部のラベル分の余白
const GROUP_STACK_EXTRA = 24;  // 別グループが上下に並ぶとき、行の間隔に足す分

const EDGE_GAP = 8;      // 矢印の端とノードの間隔
const PORT_SHIFT = 14;   // 同じ辺に出る矢印と入る矢印があるとき、互いをずらす量
const LANE_SPACING = 12; // 同じ隙間を通る無関係な矢印同士の間隔

const COLOR = {
  background: '#ffffff',
  text: '#111827',
  ink: '#1e3a5f',      // ノード枠・グループ枠
  edge: '#7d8aa0',
  edgeLabel: '#475569',
  iconTile: '#f1f5f9',
  darkFill: '#16283f', // 左端の入口ノード
  darkText: '#ffffff',
};

/**
 * @param {object} cfg   parseYaml() の結果
 * @param {Record<string, {base64: string, framed: boolean}>} icons
 *   アイコンID → base64 SVG（fetchIcons() の結果）。無いものは文字だけで描く。
 *   framed: true のアイコンは、skillicons と見た目を揃えるため角丸タイルに載せる。
 */
export function renderSvg(cfg, icons = {}) {
  const nodes = cfg.nodes || [];
  const groups = cfg.groups || [];
  const layout = computeLayout(nodes, groups);
  const routes = routeEdges(cfg.edges || [], nodes, layout);

  // 描画順 = 重なり順（後ろほど手前）
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}" font-family="sans-serif">`,
    `<rect width="${layout.width}" height="${layout.height}" rx="20" fill="${COLOR.background}"/>`,
    `<text x="${PADDING}" y="${PADDING + 6}" fill="${COLOR.text}" font-size="20" font-weight="700">${esc(cfg.title || '')}</text>`,
    ...groups.flatMap(g => renderGroup(g, nodes, layout)),
    ...routes.map(renderEdge),
    ...nodes.flatMap(n => renderNode(n, icons[n.icon], layout)),
    ...routes.flatMap(renderEdgeLabel),
    `<defs><marker id="a" markerWidth="7" markerHeight="7" refX="5.5" refY="3.5" orient="auto-start-reverse"><path d="M0 0 L7 3.5 L0 7 z" fill="${COLOR.edge}"/></marker></defs></svg>`,
  ].join('\n');
}

// ---------- レイアウト ----------

function computeLayout(nodes, groups) {
  const cols = Math.max(...nodes.map(colOf)) + 1;
  const rows = Math.max(...nodes.map(rowOf)) + 1;

  // 別々のグループが上下に接する行の間は広げる（枠同士がくっつかないように）
  const spans = groups.map(g => groupSpan(g, nodes)).filter(Boolean);
  const rowGaps = [];
  for (let r = 0; r < rows - 1; r++) {
    const stacked = spans.some(a => a.maxRow === r && spans.some(b =>
      b !== a && b.minRow === r + 1 && a.minCol <= b.maxCol && b.minCol <= a.maxCol));
    rowGaps.push(GAP_Y + (stacked ? GROUP_STACK_EXTRA : 0));
  }

  const rowTops = [];
  let y = PADDING + TITLE_HEIGHT;
  for (let r = 0; r < rows; r++) {
    rowTops.push(y);
    y += NODE_HEIGHT + (rowGaps[r] ?? 0);
  }

  const occupied = new Set(nodes.map(n => cellKey(colOf(n), rowOf(n))));

  return {
    cols,
    rows,
    width: PADDING * 2 + cols * NODE_WIDTH + (cols - 1) * GAP_X,
    height: rowTops[rows - 1] + NODE_HEIGHT + PADDING,
    isOccupied: (c, r) => occupied.has(cellKey(c, r)),
    topLeft: node => ({
      x: PADDING + colOf(node) * (NODE_WIDTH + GAP_X),
      y: rowTops[rowOf(node)],
    }),
    // 列 c と列 c+1 の間の隙間の中心 x（c = -1 や最終列なら外側の余白）
    colGapX: c => PADDING + c * (NODE_WIDTH + GAP_X) + NODE_WIDTH + GAP_X / 2,
    // 行 r と行 r+1 の間の隙間の中心 y（最終行なら下の余白）
    rowGapY: r => rowTops[r] + NODE_HEIGHT + (rowGaps[r] ?? GAP_Y) / 2,
  };
}

function groupSpan(group, nodes) {
  const members = nodes.filter(n => n.group === group.id);
  if (!members.length) return null;
  return {
    minCol: Math.min(...members.map(colOf)),
    maxCol: Math.max(...members.map(colOf)),
    minRow: Math.min(...members.map(rowOf)),
    maxRow: Math.max(...members.map(rowOf)),
  };
}

// ---------- 矢印の経路 ----------
//
// 1. 経路の形を決める（どの辺から出て、どの隙間を通るか）
//    - 横方向に離れている → 出る側の辺から出て、相手の手前の列の隙間で縦に移動
//      （途中の行にノードがあれば、別の隙間を使って迂回する）
//    - 同じ列 → 上下にまっすぐ。間にノードがあれば横の隙間を通って迂回する
// 2. 同じ辺に「出る矢印」と「入る矢印」があれば、出入り口をずらす
// 3. 同じ隙間を通る無関係な矢印は、レーンを分けて重ならないようにする
//    （同じノードから出る / 同じノードに入る矢印は、まとめて1本の幹にする）

function routeEdges(edges, nodes, layout) {
  const nodeById = Object.fromEntries(nodes.map(n => [n.id, n]));
  const routes = [];
  for (const edge of edges) {
    const from = nodeById[edge.from];
    const to = nodeById[edge.to];
    if (!from || !to || from === to) continue;
    routes.push({ edge, from, to, ...planRoute(from, to, layout) });
  }
  assignPorts(routes, layout);
  assignLanes(routes, layout);
  for (const r of routes) r.points = buildPoints(r, layout);
  return routes;
}

function planRoute(from, to, layout) {
  const [c1, r1, c2, r2] = [colOf(from), rowOf(from), colOf(to), rowOf(to)];

  if (c1 === c2) {
    const step = Math.sign(r2 - r1);
    const blocked = range(r1 + step, r2).some(r => layout.isOccupied(c1, r));
    if (!blocked) {
      return { kind: 'vertical', exit: step > 0 ? 'bottom' : 'top', entry: step > 0 ? 'top' : 'bottom' };
    }
    // 間にノードがある → 横の隙間を通って迂回（右端の列なら左側を使う）
    const useLeft = c1 === layout.cols - 1 && c1 > 0;
    const side = useLeft ? 'left' : 'right';
    return { kind: 'detour', exit: side, entry: side, channels: [{ axis: 'v', gap: useLeft ? c1 - 1 : c1 }] };
  }

  const step = Math.sign(c2 - c1);
  const exit = step > 0 ? 'right' : 'left';
  const entry = step > 0 ? 'left' : 'right';
  const gapNearTarget = step > 0 ? c2 - 1 : c2;
  const gapNearSource = step > 0 ? c1 : c1 - 1;
  const between = range(c1 + step, c2);

  // 出発した行を横に進み、相手の手前で縦に移動する
  if (!between.some(c => layout.isOccupied(c, r1))) {
    return { kind: 'elbow', exit, entry, channels: [{ axis: 'v', gap: gapNearTarget }] };
  }
  // 先に縦に移動し、相手の行を横に進む
  if (!between.some(c => layout.isOccupied(c, r2))) {
    return { kind: 'elbow', exit, entry, channels: [{ axis: 'v', gap: gapNearSource }] };
  }
  // どちらの行もふさがっている → 行の間の隙間を通る
  const rowGap = r2 > r1 ? r1
    : r2 < r1 ? r1 - 1
    : r1 < layout.rows - 1 ? r1 : r1 - 1;
  return {
    kind: 'channel',
    exit,
    entry,
    channels: [
      { axis: 'v', gap: gapNearSource },
      { axis: 'h', gap: Math.max(rowGap, 0) },
      { axis: 'v', gap: gapNearTarget },
    ],
  };
}

// 同じノードの同じ辺に、出る矢印と入る矢印の両方があるときだけずらす。
// 相手が上（左）にある束は上（左）へ、下（右）にある束は下（右）へずらし、
// 相手が正面にある束は中央のまま（まっすぐな矢印を曲げない）。
function assignPorts(routes, layout) {
  const sides = new Map(); // "nodeId:side" → { out: [...], in: [...] }
  const attach = (node, side, role, other) => {
    const key = `${node.id}:${side}`;
    if (!sides.has(key)) sides.set(key, { node, side, out: [], in: [] });
    sides.get(key)[role].push(other);
  };
  for (const r of routes) {
    attach(r.from, r.exit, 'out', r.to);
    attach(r.to, r.entry, 'in', r.from);
  }

  const shifts = new Map(); // "nodeId:side:role" → ずらす量
  for (const [key, s] of sides) {
    if (!s.out.length || !s.in.length) continue;
    const vertical = s.side === 'left' || s.side === 'right';
    const axis = n => (vertical ? rowOf(n) : colOf(n));
    const dirOf = others => Math.sign(others.reduce((sum, n) => sum + axis(n), 0) / others.length - axis(s.node));
    const outDir = dirOf(s.out);
    const inDir = dirOf(s.in);
    const [outShift, inShift] = outDir !== inDir
      ? [outDir * PORT_SHIFT, inDir * PORT_SHIFT]
      : [-PORT_SHIFT, PORT_SHIFT];
    shifts.set(`${key}:out`, outShift);
    shifts.set(`${key}:in`, inShift);
  }
  const shiftFor = (node, side, role) => shifts.get(`${node.id}:${side}:${role}`) || 0;

  for (const r of routes) {
    r.start = sidePoint(r.from, r.exit, shiftFor(r.from, r.exit, 'out'), layout);
    r.end = sidePoint(r.to, r.entry, shiftFor(r.to, r.entry, 'in'), layout);
  }
}

function sidePoint(node, side, shift, layout) {
  const { x, y } = layout.topLeft(node);
  switch (side) {
    case 'right': return { x: x + NODE_WIDTH + EDGE_GAP, y: y + NODE_HEIGHT / 2 + shift };
    case 'left': return { x: x - EDGE_GAP, y: y + NODE_HEIGHT / 2 + shift };
    case 'top': return { x: x + NODE_WIDTH / 2 + shift, y: y - EDGE_GAP };
    default: return { x: x + NODE_WIDTH / 2 + shift, y: y + NODE_HEIGHT + EDGE_GAP };
  }
}

// 同じ隙間を通る矢印にレーンを割り当てる。
// 通る範囲が重なり、かつ出発点も到着点も違う矢印同士は、別のレーンにする。
function assignLanes(routes, layout) {
  const byChannel = new Map();
  for (const r of routes) {
    // 出入り口の高さが同じなら縦に移動しないので、隙間は使わない
    if (r.kind === 'elbow' && r.start.y === r.end.y) continue;
    for (const ch of r.channels || []) {
      const key = `${ch.axis}:${ch.gap}`;
      if (!byChannel.has(key)) byChannel.set(key, []);
      byChannel.get(key).push({ route: r, ch, span: channelSpan(r, ch, layout) });
    }
  }

  for (const [key, items] of byChannel) {
    const lanes = [];
    for (const item of items) {
      let lane = lanes.findIndex(members => members.every(other => !conflicts(item, other)));
      if (lane < 0) {
        lane = lanes.length;
        lanes.push([]);
      }
      lanes[lane].push(item);
    }
    const ordered = key.startsWith('v:') ? orderLanes(lanes, layout) : lanes;
    ordered.forEach((members, i) => {
      for (const item of members) item.ch.offset = (i - (ordered.length - 1) / 2) * LANE_SPACING;
    });
  }
}

// 縦の隙間のレーンを左右に並べる。
// 隙間の左のノードと右のノードが同じ高さで矢印を出し入れしていると、
// 横線同士がつながって別の矢印に見えてしまう。
// 左のノードにつながるレーンを左側に置き、横線が重ならないようにする。
function orderLanes(lanes, layout) {
  const attachments = members => members.flatMap(({ route, ch }) => {
    const x = layout.colGapX(ch.gap);
    const ends = [];
    const idx = route.channels.indexOf(ch);
    if (idx === 0) ends.push(route.start);
    if (idx === route.channels.length - 1) ends.push(route.end);
    return ends.map(p => ({ left: p.x < x, y: p.y }));
  });
  const ends = lanes.map(attachments);
  const mustBeLeftOf = (a, b) => ends[a].some(p => p.left && ends[b].some(q => !q.left && Math.abs(p.y - q.y) < 1));

  // 制約に沿って並べる（矛盾があれば元の順のまま残す）
  const remaining = lanes.map((_, i) => i);
  const order = [];
  while (remaining.length) {
    const next = remaining.find(i => !remaining.some(j => j !== i && mustBeLeftOf(j, i) && !mustBeLeftOf(i, j)))
      ?? remaining[0];
    order.push(next);
    remaining.splice(remaining.indexOf(next), 1);
  }
  return order.map(i => lanes[i]);
}

function channelSpan(route, ch, layout) {
  if (ch.axis === 'h') {
    const [a, b] = route.channels.filter(c => c.axis === 'v').map(c => layout.colGapX(c.gap));
    return [Math.min(a, b), Math.max(a, b)];
  }
  // 縦の隙間: 始点・終点の y と、横の隙間の y の間
  const hy = route.channels.find(c => c.axis === 'h');
  const ys = hy
    ? [route.channels.indexOf(ch) === 0 ? route.start.y : route.end.y, layout.rowGapY(hy.gap)]
    : [route.start.y, route.end.y];
  return [Math.min(...ys), Math.max(...ys)];
}

function conflicts(a, b) {
  const overlap = a.span[0] <= b.span[1] && b.span[0] <= a.span[1];
  const sharesEnd = a.route.from === b.route.from || a.route.to === b.route.to;
  return overlap && !sharesEnd;
}

function buildPoints(route, layout) {
  const { start, end } = route;
  const chX = ch => layout.colGapX(ch.gap) + (ch.offset || 0);
  const chY = ch => layout.rowGapY(ch.gap) + (ch.offset || 0);
  let points;

  switch (route.kind) {
    case 'vertical': {
      // 出入り口がずれて x が合わないときは、行の間で横にずれる
      const midY = (start.y + end.y) / 2;
      points = [start, { x: start.x, y: midY }, { x: end.x, y: midY }, end];
      break;
    }
    case 'detour':
    case 'elbow': {
      const x = chX(route.channels[0]);
      points = [start, { x, y: start.y }, { x, y: end.y }, end];
      break;
    }
    case 'channel': {
      const [v1, h, v2] = route.channels;
      const x1 = chX(v1), y = chY(h), x2 = chX(v2);
      points = [start, { x: x1, y: start.y }, { x: x1, y }, { x: x2, y }, { x: x2, y: end.y }, end];
      break;
    }
  }
  return simplify(points);
}

// 重複点と、一直線上の中間点を取り除く
function simplify(points) {
  const out = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && last.x === p.x && last.y === p.y) continue;
    const prev = out[out.length - 2];
    if (prev && ((prev.x === last.x && last.x === p.x) || (prev.y === last.y && last.y === p.y))) {
      out[out.length - 1] = p;
      continue;
    }
    out.push(p);
  }
  return out;
}

function pathData(points) {
  const [first, ...rest] = points;
  if (rest.length === 1) return `M${first.x} ${first.y} L${rest[0].x} ${rest[0].y}`;
  let d = `M${first.x} ${first.y}`;
  let prev = first;
  for (const p of rest) {
    d += p.y === prev.y ? ` H${p.x}` : p.x === prev.x ? ` V${p.y}` : ` L${p.x} ${p.y}`;
    prev = p;
  }
  return d;
}

// ---------- 描画 ----------

// 所属ノードをすべて囲む破線の枠。
// 1つの枠で囲むと関係ないノードまで入ってしまうときは、
// 隣り合うノードのまとまりごとに枠を分ける。
function renderGroup(group, nodes, layout) {
  const members = nodes.filter(n => n.group === group.id);
  if (!members.length) return [];

  const span = groupSpan(group, nodes);
  const enclosesOthers = nodes.some(n => n.group !== group.id
    && colOf(n) >= span.minCol && colOf(n) <= span.maxCol
    && rowOf(n) >= span.minRow && rowOf(n) <= span.maxRow);
  const clusters = enclosesOthers ? adjacentClusters(members) : [members];
  return clusters.flatMap(cluster => renderGroupBox(group, cluster, layout));
}

// 縦横斜めに隣り合うノード同士を1つのまとまりにする
function adjacentClusters(members) {
  const clusters = [];
  const seen = new Set();
  for (const start of members) {
    if (seen.has(start)) continue;
    const cluster = [];
    const stack = [start];
    seen.add(start);
    while (stack.length) {
      const n = stack.pop();
      cluster.push(n);
      for (const m of members) {
        if (!seen.has(m) && Math.abs(colOf(m) - colOf(n)) <= 1 && Math.abs(rowOf(m) - rowOf(n)) <= 1) {
          seen.add(m);
          stack.push(m);
        }
      }
    }
    clusters.push(cluster);
  }
  return clusters;
}

function renderGroupBox(group, members, layout) {
  const xs = members.map(n => layout.topLeft(n).x);
  const ys = members.map(n => layout.topLeft(n).y);
  const left = Math.min(...xs) - GROUP_INSET;
  const top = Math.min(...ys) - GROUP_INSET - GROUP_LABEL_SPACE;
  const right = Math.max(...xs) + NODE_WIDTH + GROUP_INSET;
  const bottom = Math.max(...ys) + NODE_HEIGHT + GROUP_INSET;

  return [
    `<rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" rx="10" fill="none" stroke="${COLOR.ink}" stroke-dasharray="5 4"/>`,
    `<text x="${left + 10}" y="${top + 20}" fill="${COLOR.ink}" font-size="14" font-weight="700">${esc(group.label)}</text>`,
  ];
}

function renderEdge(route) {
  const startMarker = route.edge.both ? ' marker-start="url(#a)"' : '';
  return `<path d="${pathData(route.points)}" fill="none" stroke="${COLOR.edge}" stroke-width="1.2" marker-end="url(#a)"${startMarker}/>`;
}

// 矢印のラベルは、経路のうち一番長い区間の中央に置く
function renderEdgeLabel(route) {
  if (route.edge.label == null || route.edge.label === '') return [];
  let best = null;
  for (let i = 1; i < route.points.length; i++) {
    const a = route.points[i - 1], b = route.points[i];
    const len = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    if (!best || len > best.len) best = { len, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }
  return [
    `<text x="${best.x}" y="${best.y + 4}" fill="${COLOR.edgeLabel}" font-size="11" text-anchor="middle" stroke="${COLOR.background}" stroke-width="4" stroke-linejoin="round" paint-order="stroke">${esc(route.edge.label)}</text>`,
  ];
}

// ノードの箱 + アイコン + ラベル
// グループに属さない左端のノードは「入口」として濃い色で塗る。
function renderNode(node, icon, layout) {
  const { x, y } = layout.topLeft(node);
  const isEntry = !node.group && colOf(node) === 0;
  const fill = isEntry ? COLOR.darkFill : COLOR.background;
  const textColor = isEntry ? COLOR.darkText : COLOR.text;
  const centerX = x + NODE_WIDTH / 2;

  const out = [
    `<rect x="${x}" y="${y}" width="${NODE_WIDTH}" height="${NODE_HEIGHT}" rx="8" fill="${fill}" stroke="${COLOR.ink}" stroke-width="1.6"/>`,
  ];

  if (node.icon && icon) {
    const iconX = centerX - ICON_SIZE / 2;
    const iconY = y + ICON_TOP;
    if (icon.framed) {
      const inner = ICON_SIZE - ICON_TILE_INSET * 2;
      out.push(
        `<rect x="${iconX}" y="${iconY}" width="${ICON_SIZE}" height="${ICON_SIZE}" rx="12" fill="${COLOR.iconTile}"/>`,
        `<image x="${iconX + ICON_TILE_INSET}" y="${iconY + ICON_TILE_INSET}" width="${inner}" height="${inner}" href="data:image/svg+xml;base64,${icon.base64}"/>`,
      );
    } else {
      out.push(
        `<image x="${iconX}" y="${iconY}" width="${ICON_SIZE}" height="${ICON_SIZE}" href="data:image/svg+xml;base64,${icon.base64}"/>`,
      );
    }
    out.push(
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
function cellKey(c, r) { return `${c},${r}`; }

// a から b の手前までの整数（a を含み b を含まない）。
// range(r1 + step, r2) で「r1 と r2 の間」になる。
function range(a, b) {
  const out = [];
  const step = Math.sign(b - a);
  for (let i = a; i !== b; i += step) out.push(i);
  return out;
}

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
