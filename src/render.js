// 設定オブジェクト → 構成図 SVG 文字列
//
// レイアウトはグリッド: 各ノードの col / row から位置が決まる。
//
//   ┌──────────────────────────────────────────┐
//   │ PADDING                                  │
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
// 隙間にグループの枠があるときは、枠と枠の間の空いている帯の中央を通す
// （矢印が破線の枠に重ならないように）。
//
// 画像の大きさは、描いたもの全体に PADDING を足した範囲。

const NODE_WIDTH = 150;
const NODE_HEIGHT = 96;
const GAP_X = 84;
const GAP_Y = 52;
const PADDING = 32;

const ICON_SIZE = 52;
const ICON_TOP = 12;
const ICON_LABEL_BASELINE = 84; // アイコンありの場合、ラベルはノード下部
const ICON_TILE_INSET = 9; // skillicons 以外のアイコンを置くタイルの余白

const GROUP_INSET = 26; // グループ枠とノードの間隔（矢印の先端が枠の内側に収まる幅）
const GROUP_LABEL_SPACE = 16; // グループ枠上部のラベル分の余白
const CHANNEL_MIN = 32; // 矢印が沿って走る隙間で、枠と枠の間に最低限空ける帯の幅
const GROUP_SPACING = 20; // 別々のグループの枠が向かい合うときの間隔

const EDGE_GAP = 8; // 矢印の端とノードの間隔
const PORT_SHIFT = 14; // 同じ辺に出る矢印と入る矢印があるとき、互いをずらす量
const LANE_SPACING = 12; // 同じ隙間を通る無関係な矢印同士の間隔

const LABEL_FONT = 11;
const LABEL_HEIGHT = 26; // 矢印のラベルの札の高さ（文字の上下に 6px ずつ余白）
const LABEL_PAD = 3; // ラベルの周りに空ける余白（ノード・線・他のラベルとの間）
const LABEL_ROOM = 14; // 線の上に置くとき、ラベルの両脇に見えている線の長さ
const LABEL_OFFSET = 2; // 線の脇に置くとき、線とラベルの札の間隔

const COLOR = {
  background: "#ffffff",
  text: "#111827",
  ink: "#1e3a5f", // ノード枠・グループ枠
  edge: "#7d8aa0",
  edgeLabel: "#475569",
  iconTile: "#f1f5f9",
  darkFill: "#16283f", // 左端の入口ノード
  darkText: "#ffffff",
};

/**
 * @param {object} cfg   parseYaml() の結果
 * @param {Record<string, {base64: string, framed: boolean}>} icons
 *   ノードID → base64 SVG（fetchIcons() の結果）。無いものは文字だけで描く。
 *   framed: true のアイコンは、skillicons と見た目を揃えるため角丸タイルに載せる。
 */
export function renderSvg(cfg, icons = {}) {
  const nodes = cfg.nodes || [];
  const groups = cfg.groups || [];
  // 先に矢印の経路（どの隙間を通るか）を決めてから、隙間の幅を決める
  const grid = gridOf(nodes);
  const plans = planRoutes(cfg.edges || [], nodes, grid);
  const layout = computeLayout(nodes, groups, grid, plans);
  const routes = finishRoutes(plans, layout);
  const boxes = groups.flatMap((g) =>
    groupClusters(g, nodes).map((members) => groupBox(g, members, layout)),
  );
  const groupSvg = boxes.flatMap(renderGroupBox);
  const labels = placeEdgeLabels(routes, nodes, boxes, layout);

  // 描いたもの（ノード・グループ枠・矢印）全体を囲む範囲 + 余白を画像の大きさにする
  const xs = [],
    ys = [];
  for (const n of nodes) {
    const { x, y } = layout.topLeft(n);
    xs.push(x, x + NODE_WIDTH);
    ys.push(y, y + NODE_HEIGHT);
  }
  for (const m of groupSvg
    .join("")
    .matchAll(
      /<rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/g,
    )) {
    const [x, y, w, h] = m.slice(1).map(Number);
    xs.push(x, x + w);
    ys.push(y, y + h);
  }
  for (const r of routes)
    for (const p of r.points) {
      xs.push(p.x);
      ys.push(p.y);
    }
  for (const l of labels) {
    xs.push(l.x, l.x + l.w);
    ys.push(l.y, l.y + l.h);
  }
  const minX = Math.min(...xs) - PADDING;
  const minY = Math.min(...ys) - PADDING;
  const width = Math.max(...xs) + PADDING - minX;
  const height = Math.max(...ys) + PADDING - minY;

  // 描画順 = 重なり順（後ろほど手前）
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${minX} ${minY} ${width} ${height}" font-family="sans-serif">`,
    `<rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="${COLOR.background}"/>`,
    ...groupSvg,
    ...routes.map(renderEdge),
    ...nodes.flatMap((n) => renderNode(n, icons[n.id], layout)),
    ...labels.flatMap(renderEdgeLabel),
    `<defs><marker id="a" markerWidth="7" markerHeight="7" refX="5.5" refY="3.5" orient="auto-start-reverse"><path d="M0 0 L7 3.5 L0 7 z" fill="${COLOR.edge}"/></marker></defs></svg>`,
  ].join("\n");
}

// ---------- レイアウト ----------

function gridOf(nodes) {
  const occupied = new Set(nodes.map((n) => cellKey(colOf(n), rowOf(n))));
  return {
    cols: Math.max(...nodes.map(colOf)) + 1,
    rows: Math.max(...nodes.map(rowOf)) + 1,
    isOccupied: (c, r) => occupied.has(cellKey(c, r)),
  };
}

function computeLayout(nodes, groups, grid, plans) {
  const { cols, rows } = grid;
  const spans = groups.flatMap((g) => groupClusters(g, nodes)).map(spanOf);

  // 矢印が隙間に沿って走るか（横切るだけなら枠と重ならない）
  const used = new Set(
    plans.flatMap((p) =>
      (p.channels || []).map((ch) => `${ch.axis}:${ch.gap}`),
    ),
  );

  // 隙間の両側に、グループの枠がどれだけ食い込むか（行 / 列ごと）
  //   列 c の右 / 列 c+1 の左、行 r の下 / 行 r+1 の上（上はグループ名の分も）
  const colSides = (c, r) => ({
    before: spans.some(
      (g) => g.maxCol === c && (r == null || (g.minRow <= r && r <= g.maxRow)),
    )
      ? GROUP_INSET
      : 0,
    after: spans.some(
      (g) =>
        g.minCol === c + 1 && (r == null || (g.minRow <= r && r <= g.maxRow)),
    )
      ? GROUP_INSET
      : 0,
  });
  const rowSides = (r, c) => ({
    before: spans.some(
      (g) => g.maxRow === r && (c == null || (g.minCol <= c && c <= g.maxCol)),
    )
      ? GROUP_INSET
      : 0,
    after: spans.some(
      (g) =>
        g.minRow === r + 1 && (c == null || (g.minCol <= c && c <= g.maxCol)),
    )
      ? GROUP_INSET + GROUP_LABEL_SPACE
      : 0,
  });

  // 隙間の幅
  //   矢印が沿って走る隙間: 枠と枠の間に CHANNEL_MIN 以上の帯を残す
  //   そうでない隙間: 向かい合う枠同士の間に GROUP_SPACING を残す
  const gapSize = (base, sides, used, across) =>
    Math.max(
      base,
      used ? sides.before + sides.after + CHANNEL_MIN : 0,
      ...across.map(({ before, after }) =>
        before && after ? before + after + GROUP_SPACING : 0,
      ),
    );
  // 隣り合う列 / 行をつなぐ矢印のラベルが、線の上に収まるだけの幅
  const labelCol = [],
    labelRow = [];
  for (const p of plans) {
    if (!hasLabel(p.edge)) continue;
    const [c1, r1, c2, r2] = [
      colOf(p.from),
      rowOf(p.from),
      colOf(p.to),
      rowOf(p.to),
    ];
    if (Math.abs(c1 - c2) === 1) {
      const c = Math.min(c1, c2);
      labelCol[c] = Math.max(
        labelCol[c] ?? 0,
        labelWidth(p.edge.label) + (EDGE_GAP + LABEL_ROOM) * 2,
      );
    } else if (c1 === c2 && Math.abs(r1 - r2) === 1) {
      const r = Math.min(r1, r2);
      labelRow[r] = Math.max(
        labelRow[r] ?? 0,
        LABEL_HEIGHT + (EDGE_GAP + LABEL_ROOM) * 2,
      );
    }
  }

  const colGaps = range(0, cols - 1).map((c) =>
    Math.max(
      labelCol[c] ?? 0,
      gapSize(
        GAP_X,
        colSides(c),
        used.has(`v:${c}`),
        range(0, rows).map((r) => colSides(c, r)),
      ),
    ),
  );
  const rowGaps = range(0, rows - 1).map((r) =>
    Math.max(
      labelRow[r] ?? 0,
      gapSize(
        GAP_Y,
        rowSides(r),
        used.has(`h:${r}`),
        range(0, cols).map((c) => rowSides(r, c)),
      ),
    ),
  );
  // 帯の中央（矢印の通り道）の、隙間の始まりからの距離
  const bandCenter = (size, { before, after }) =>
    before + (size - before - after) / 2;

  const colLefts = [];
  let x = 0;
  for (let c = 0; c < cols; c++) {
    colLefts.push(x);
    x += NODE_WIDTH + (colGaps[c] ?? 0);
  }
  const rowTops = [];
  let y = 0;
  for (let r = 0; r < rows; r++) {
    rowTops.push(y);
    y += NODE_HEIGHT + (rowGaps[r] ?? 0);
  }

  return {
    ...grid,
    topLeft: (node) => ({ x: colLefts[colOf(node)], y: rowTops[rowOf(node)] }),
    // 列 c と列 c+1 の間の通り道の x（c = -1 や最終列なら外側）
    colGapX: (c) => {
      const sides = colSides(c);
      const size =
        colGaps[c] ?? Math.max(GAP_X, sides.before + sides.after + CHANNEL_MIN);
      const start = c < 0 ? colLefts[0] - size : colLefts[c] + NODE_WIDTH;
      return start + bandCenter(size, sides);
    },
    // 行 r と行 r+1 の間の通り道の y（最終行なら下の外側）
    rowGapY: (r) => {
      const sides = rowSides(r);
      const size =
        rowGaps[r] ?? Math.max(GAP_Y, sides.before + sides.after + CHANNEL_MIN);
      return rowTops[r] + NODE_HEIGHT + bandCenter(size, sides);
    },
  };
}

// グループの枠として描くノードのまとまり（ふつうは1つ。分かれて描くときは複数）。
// 1つの枠で囲むと関係ないノードまで入ってしまうときは、隣り合うノードのまとまりごとに分ける。
function groupClusters(group, nodes) {
  const members = nodes.filter((n) => n.group === group.id);
  if (!members.length) return [];
  const span = spanOf(members);
  const enclosesOthers = nodes.some(
    (n) =>
      n.group !== group.id &&
      colOf(n) >= span.minCol &&
      colOf(n) <= span.maxCol &&
      rowOf(n) >= span.minRow &&
      rowOf(n) <= span.maxRow,
  );
  return enclosesOthers ? adjacentClusters(members) : [members];
}

function spanOf(members) {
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

function planRoutes(edges, nodes, grid) {
  const nodeById = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const routes = [];
  for (const edge of edges) {
    const from = nodeById[edge.from];
    const to = nodeById[edge.to];
    if (!from || !to || from === to) continue;
    routes.push({ edge, from, to, ...planRoute(from, to, grid) });
  }
  return routes;
}

function finishRoutes(routes, layout) {
  assignPorts(routes, layout);
  assignLanes(routes, layout);
  for (const r of routes) r.points = buildPoints(r, layout);
  return routes;
}

function planRoute(from, to, layout) {
  const [c1, r1, c2, r2] = [colOf(from), rowOf(from), colOf(to), rowOf(to)];

  if (c1 === c2) {
    const step = Math.sign(r2 - r1);
    const blocked = range(r1 + step, r2).some((r) => layout.isOccupied(c1, r));
    if (!blocked) {
      return {
        kind: "vertical",
        exit: step > 0 ? "bottom" : "top",
        entry: step > 0 ? "top" : "bottom",
      };
    }
    // 間にノードがある → 横の隙間を通って迂回（右端の列なら左側を使う）
    const useLeft = c1 === layout.cols - 1 && c1 > 0;
    const side = useLeft ? "left" : "right";
    return {
      kind: "detour",
      exit: side,
      entry: side,
      channels: [{ axis: "v", gap: useLeft ? c1 - 1 : c1 }],
    };
  }

  const step = Math.sign(c2 - c1);
  const exit = step > 0 ? "right" : "left";
  const entry = step > 0 ? "left" : "right";
  const gapNearTarget = step > 0 ? c2 - 1 : c2;
  const gapNearSource = step > 0 ? c1 : c1 - 1;
  const between = range(c1 + step, c2);

  // 出発した行を横に進み、相手の手前で縦に移動する
  if (!between.some((c) => layout.isOccupied(c, r1))) {
    return {
      kind: "elbow",
      exit,
      entry,
      channels: [{ axis: "v", gap: gapNearTarget }],
    };
  }
  // 先に縦に移動し、相手の行を横に進む
  if (!between.some((c) => layout.isOccupied(c, r2))) {
    return {
      kind: "elbow",
      exit,
      entry,
      channels: [{ axis: "v", gap: gapNearSource }],
    };
  }
  // どちらの行もふさがっている → 行の間の隙間を通る
  const rowGap =
    r2 > r1 ? r1 : r2 < r1 ? r1 - 1 : r1 < layout.rows - 1 ? r1 : r1 - 1;
  return {
    kind: "channel",
    exit,
    entry,
    channels: [
      { axis: "v", gap: gapNearSource },
      { axis: "h", gap: Math.max(rowGap, 0) },
      { axis: "v", gap: gapNearTarget },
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
    attach(r.from, r.exit, "out", r.to);
    attach(r.to, r.entry, "in", r.from);
  }

  const shifts = new Map(); // "nodeId:side:role" → ずらす量
  for (const [key, s] of sides) {
    if (!s.out.length || !s.in.length) continue;
    const vertical = s.side === "left" || s.side === "right";
    const axis = (n) => (vertical ? rowOf(n) : colOf(n));
    const dirOf = (others) =>
      Math.sign(
        others.reduce((sum, n) => sum + axis(n), 0) / others.length -
          axis(s.node),
      );
    const outDir = dirOf(s.out);
    const inDir = dirOf(s.in);
    const [outShift, inShift] =
      outDir !== inDir
        ? [outDir * PORT_SHIFT, inDir * PORT_SHIFT]
        : [-PORT_SHIFT, PORT_SHIFT];
    shifts.set(`${key}:out`, outShift);
    shifts.set(`${key}:in`, inShift);
  }
  const shiftFor = (node, side, role) =>
    shifts.get(`${node.id}:${side}:${role}`) || 0;

  for (const r of routes) {
    r.start = sidePoint(
      r.from,
      r.exit,
      shiftFor(r.from, r.exit, "out"),
      layout,
    );
    r.end = sidePoint(r.to, r.entry, shiftFor(r.to, r.entry, "in"), layout);
  }
}

function sidePoint(node, side, shift, layout) {
  const { x, y } = layout.topLeft(node);
  switch (side) {
    case "right":
      return { x: x + NODE_WIDTH + EDGE_GAP, y: y + NODE_HEIGHT / 2 + shift };
    case "left":
      return { x: x - EDGE_GAP, y: y + NODE_HEIGHT / 2 + shift };
    case "top":
      return { x: x + NODE_WIDTH / 2 + shift, y: y - EDGE_GAP };
    default:
      return { x: x + NODE_WIDTH / 2 + shift, y: y + NODE_HEIGHT + EDGE_GAP };
  }
}

// 同じ隙間を通る矢印にレーンを割り当てる。
// 通る範囲が重なり、かつ出発点も到着点も違う矢印同士は、別のレーンにする。
function assignLanes(routes, layout) {
  const byChannel = new Map();
  for (const r of routes) {
    // 出入り口の高さが同じなら縦に移動しないので、隙間は使わない
    if (r.kind === "elbow" && r.start.y === r.end.y) continue;
    for (const ch of r.channels || []) {
      const key = `${ch.axis}:${ch.gap}`;
      if (!byChannel.has(key)) byChannel.set(key, []);
      byChannel
        .get(key)
        .push({ route: r, ch, span: channelSpan(r, ch, layout) });
    }
  }

  for (const [key, items] of byChannel) {
    const lanes = [];
    for (const item of items) {
      let lane = lanes.findIndex((members) =>
        members.every((other) => !conflicts(item, other)),
      );
      if (lane < 0) {
        lane = lanes.length;
        lanes.push([]);
      }
      lanes[lane].push(item);
    }
    const ordered = key.startsWith("v:") ? orderLanes(lanes, layout) : lanes;
    ordered.forEach((members, i) => {
      for (const item of members)
        item.ch.offset = (i - (ordered.length - 1) / 2) * LANE_SPACING;
    });
  }
}

// 縦の隙間のレーンを左右に並べる。
// 隙間の左のノードと右のノードが同じ高さで矢印を出し入れしていると、
// 横線同士がつながって別の矢印に見えてしまう。
// 左のノードにつながるレーンを左側に置き、横線が重ならないようにする。
function orderLanes(lanes, layout) {
  const attachments = (members) =>
    members.flatMap(({ route, ch }) => {
      const x = layout.colGapX(ch.gap);
      const ends = [];
      const idx = route.channels.indexOf(ch);
      if (idx === 0) ends.push(route.start);
      if (idx === route.channels.length - 1) ends.push(route.end);
      return ends.map((p) => ({ left: p.x < x, y: p.y }));
    });
  const ends = lanes.map(attachments);
  const mustBeLeftOf = (a, b) =>
    ends[a].some(
      (p) => p.left && ends[b].some((q) => !q.left && Math.abs(p.y - q.y) < 1),
    );

  // 制約に沿って並べる（矛盾があれば元の順のまま残す）
  const remaining = lanes.map((_, i) => i);
  const order = [];
  while (remaining.length) {
    const next =
      remaining.find(
        (i) =>
          !remaining.some(
            (j) => j !== i && mustBeLeftOf(j, i) && !mustBeLeftOf(i, j),
          ),
      ) ?? remaining[0];
    order.push(next);
    remaining.splice(remaining.indexOf(next), 1);
  }
  return order.map((i) => lanes[i]);
}

function channelSpan(route, ch, layout) {
  if (ch.axis === "h") {
    const [a, b] = route.channels
      .filter((c) => c.axis === "v")
      .map((c) => layout.colGapX(c.gap));
    return [Math.min(a, b), Math.max(a, b)];
  }
  // 縦の隙間: 始点・終点の y と、横の隙間の y の間
  const hy = route.channels.find((c) => c.axis === "h");
  const ys = hy
    ? [
        route.channels.indexOf(ch) === 0 ? route.start.y : route.end.y,
        layout.rowGapY(hy.gap),
      ]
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
  const chX = (ch) => layout.colGapX(ch.gap) + (ch.offset || 0);
  const chY = (ch) => layout.rowGapY(ch.gap) + (ch.offset || 0);
  let points;

  switch (route.kind) {
    case "vertical": {
      // 出入り口がずれて x が合わないときは、行の間で横にずれる
      const midY = (start.y + end.y) / 2;
      points = [start, { x: start.x, y: midY }, { x: end.x, y: midY }, end];
      break;
    }
    case "detour":
    case "elbow": {
      const x = chX(route.channels[0]);
      points = [start, { x, y: start.y }, { x, y: end.y }, end];
      break;
    }
    case "channel": {
      const [v1, h, v2] = route.channels;
      const x1 = chX(v1),
        y = chY(h),
        x2 = chX(v2);
      points = [
        start,
        { x: x1, y: start.y },
        { x: x1, y },
        { x: x2, y },
        { x: x2, y: end.y },
        end,
      ];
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
    if (
      prev &&
      ((prev.x === last.x && last.x === p.x) ||
        (prev.y === last.y && last.y === p.y))
    ) {
      out[out.length - 1] = p;
      continue;
    }
    out.push(p);
  }
  return out;
}

function pathData(points) {
  const [first, ...rest] = points;
  if (rest.length === 1)
    return `M${first.x} ${first.y} L${rest[0].x} ${rest[0].y}`;
  let d = `M${first.x} ${first.y}`;
  let prev = first;
  for (const p of rest) {
    d +=
      p.y === prev.y
        ? ` H${p.x}`
        : p.x === prev.x
          ? ` V${p.y}`
          : ` L${p.x} ${p.y}`;
    prev = p;
  }
  return d;
}

// ---------- 描画 ----------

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
        if (
          !seen.has(m) &&
          Math.abs(colOf(m) - colOf(n)) <= 1 &&
          Math.abs(rowOf(m) - rowOf(n)) <= 1
        ) {
          seen.add(m);
          stack.push(m);
        }
      }
    }
    clusters.push(cluster);
  }
  return clusters;
}

// 所属ノードを囲む破線の枠の位置と、左上のグループ名が占める範囲
function groupBox(group, members, layout) {
  const xs = members.map((n) => layout.topLeft(n).x);
  const ys = members.map((n) => layout.topLeft(n).y);
  const left = Math.min(...xs) - GROUP_INSET;
  const top = Math.min(...ys) - GROUP_INSET - GROUP_LABEL_SPACE;
  const right = Math.max(...xs) + NODE_WIDTH + GROUP_INSET;
  const bottom = Math.max(...ys) + NODE_HEIGHT + GROUP_INSET;
  const header = {
    x: left + 6,
    y: top + 6,
    w: textWidth(group.label, 14, true) + 8,
    h: 18,
  };
  return { group, left, top, right, bottom, header };
}

function renderGroupBox({ group, left, top, right, bottom }) {
  return [
    `<rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" fill="none" stroke="${COLOR.ink}" stroke-dasharray="5 4"/>`,
    `<text x="${left + 10}" y="${top + 20}" fill="${COLOR.ink}" font-size="14" font-weight="700">${esc(group.label)}</text>`,
  ];
}

function renderEdge(route) {
  const startMarker = route.edge.both ? ' marker-start="url(#a)"' : "";
  return `<path d="${pathData(route.points)}" fill="none" stroke="${COLOR.edge}" stroke-width="1.2" marker-end="url(#a)"${startMarker}/>`;
}

// 矢印のラベルの位置を決める。
// 候補は、経路の各区間について「線の上」（両脇に線が見えるだけの長さがあるとき）と
// 「線の脇」（横線なら上下、縦線なら左右）。区間の中央のほか、他の線や枠と交わる点で
// 区切った各部分の中央も試す。ノード・グループ名・他のラベルに重なる候補や、
// 他の線・破線の枠が文字を横切る候補は避け、残りから線の上・長い区間の中央を優先する。
function placeEdgeLabels(routes, nodes, boxes, layout) {
  const solids = [
    ...nodes.map((n) => ({
      ...layout.topLeft(n),
      w: NODE_WIDTH,
      h: NODE_HEIGHT,
    })),
    ...boxes.map((b) => b.header),
  ];
  const segments = routes.flatMap((r) =>
    r.points.slice(1).map((b, i) => ({ a: r.points[i], b })),
  );
  const borders = boxes.flatMap(({ left, top, right, bottom }) => [
    { a: { x: left, y: top }, b: { x: right, y: top } },
    { a: { x: left, y: bottom }, b: { x: right, y: bottom } },
    { a: { x: left, y: top }, b: { x: left, y: bottom } },
    { a: { x: right, y: top }, b: { x: right, y: bottom } },
  ]);
  const placed = [];
  const labels = [];

  for (const route of routes) {
    if (!hasLabel(route.edge)) continue;
    const text = String(route.edge.label);
    const w = labelWidth(text),
      h = LABEL_HEIGHT;
    let best = null;

    for (let i = 1; i < route.points.length; i++) {
      const a = route.points[i - 1],
        b = route.points[i];
      const own = segments.find((sg) => sg.a === a && sg.b === b);
      const horizontal = a.y === b.y;
      const along = horizontal ? "x" : "y",
        across = horizontal ? "y" : "x";
      const lo = Math.min(a[along], b[along]),
        hi = Math.max(a[along], b[along]);
      const len = hi - lo;
      if (len === 0) continue;

      // この区間と交わる線・枠の位置で区切る
      const cuts = [...segments, ...borders]
        .filter((sg) => sg !== own && sg.a[along] === sg.b[along])
        .filter((sg) => {
          const [s1, s2] = [
            Math.min(sg.a[across], sg.b[across]),
            Math.max(sg.a[across], sg.b[across]),
          ];
          return (
            sg.a[along] > lo &&
            sg.a[along] < hi &&
            s1 <= a[across] &&
            a[across] <= s2
          );
        })
        .map((sg) => sg.a[along])
        .sort((p, q) => p - q);
      const stops = [lo, ...cuts, hi];
      const positions = [
        ...new Set([
          (lo + hi) / 2,
          lo + len / 4,
          hi - len / 4,
          ...stops.slice(1).map((v, k) => (stops[k] + v) / 2),
        ]),
      ];

      for (const m of positions) {
        const at = horizontal ? { x: m, y: a.y } : { x: a.x, y: m };
        const half = (horizontal ? w : h) / 2;
        const candidates = [];
        if (m - lo >= half + LABEL_ROOM && hi - m >= half + LABEL_ROOM) {
          candidates.push({ cx: at.x, cy: at.y, onLine: true });
        }
        if (horizontal) {
          candidates.push(
            { cx: at.x, cy: at.y - LABEL_OFFSET - h / 2 },
            { cx: at.x, cy: at.y + LABEL_OFFSET + h / 2, extra: 1 },
          );
        } else {
          candidates.push(
            { cx: at.x + LABEL_OFFSET + w / 2, cy: at.y, extra: 3 },
            { cx: at.x - LABEL_OFFSET - w / 2, cy: at.y, extra: 4 },
          );
        }

        for (const c of candidates) {
          const box = { x: c.cx - w / 2, y: c.cy - h / 2, w, h };
          const roomy = {
            x: box.x - LABEL_PAD,
            y: box.y - LABEL_PAD,
            w: w + LABEL_PAD * 2,
            h: h + LABEL_PAD * 2,
          };
          let score = c.extra ?? 0;
          score += 1000 * solids.filter((o) => overlaps(roomy, o)).length;
          score += 1000 * placed.filter((o) => overlaps(roomy, o)).length;
          // 破線の枠とは、接するだけでも読みにくいので余白を多めに取る
          const clear = {
            x: roomy.x - 3,
            y: roomy.y - 3,
            w: roomy.w + 6,
            h: roomy.h + 6,
          };
          score += 200 * borders.filter((sg) => crosses(clear, sg)).length;
          score +=
            100 *
            segments.filter(
              (sg) => !(c.onLine && sg === own) && crosses(box, sg),
            ).length;
          score -= c.onLine ? 8 : 0; // 余裕があれば線の上
          score += (Math.abs(m - (lo + hi) / 2) / len) * 4; // 区間の中央寄り
          score -= Math.min(len, 300) / 100; // 長い区間
          if (!best || score < best.score) best = { score, box };
        }
      }
    }
    if (!best) continue;
    placed.push(best.box);
    labels.push({ ...best.box, text });
  }
  return labels;
}

function overlaps(p, q) {
  return (
    p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h
  );
}

// 縦横の線分が箱を横切るか（箱の辺に接するだけなら横切らない）
function crosses(box, { a, b }) {
  const [x1, x2] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
  const [y1, y2] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
  if (x1 === x2)
    return x1 > box.x && x1 < box.x + box.w && y1 < box.y + box.h && y2 > box.y;
  return y1 > box.y && y1 < box.y + box.h && x1 < box.x + box.w && x2 > box.x;
}

// 背景色の札で下の線を隠し、その上に文字を書く（線の上に置いたときは、線が札の分だけ途切れる）
function renderEdgeLabel({ text, x, y, w, h }) {
  return [
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${COLOR.background}"/>`,
    `<text x="${x + w / 2}" y="${y + h / 2 + 4}" fill="${COLOR.edgeLabel}" font-size="${LABEL_FONT}" text-anchor="middle">${esc(text)}</text>`,
  ];
}

function hasLabel(edge) {
  return edge.label != null && edge.label !== "";
}

// ラベルの札の幅（文字の左右に 8px ずつ余白。線の上に置いたとき、線が文字に迫らないように）
function labelWidth(text) {
  return textWidth(text, LABEL_FONT) + 16;
}

// 文字列の描画幅のおおよその値（全角は1文字 = フォントサイズ、半角はその6割）
function textWidth(s, size, bold = false) {
  let w = 0;
  for (const ch of String(s ?? ""))
    w += ch.codePointAt(0) > 0x2e7f ? size : size * (bold ? 0.62 : 0.58);
  return Math.ceil(w);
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
    `<rect x="${x}" y="${y}" width="${NODE_WIDTH}" height="${NODE_HEIGHT}" fill="${fill}" stroke="${COLOR.ink}" stroke-width="1.6"/>`,
  ];

  if (icon) {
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
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="96" viewBox="0 0 640 96" font-family="sans-serif">` +
    `<rect width="640" height="96" rx="12" fill="#fef2f2" stroke="#fca5a5"/>` +
    `<text x="24" y="42" fill="#991b1b" font-size="16" font-weight="700">stack-viz error</text>` +
    `<text x="24" y="68" fill="#7f1d1d" font-size="13">${esc(message)}</text></svg>`
  );
}

// ---------- helpers ----------

function colOf(node) {
  return node.col || 0;
}
function rowOf(node) {
  return node.row || 0;
}
function cellKey(c, r) {
  return `${c},${r}`;
}

// a から b の手前までの整数（a を含み b を含まない）。
// range(r1 + step, r2) で「r1 と r2 の間」になる。
function range(a, b) {
  const out = [];
  const step = Math.sign(b - a);
  for (let i = a; i !== b; i += step) out.push(i);
  return out;
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
