// stack-viz — セルフホスト用 Cloudflare Worker
//
//   GET /api/card?repo=owner/name[&branch=main][&path=stack.yaml]
//
// 指定リポジトリの stack.yaml を raw.githubusercontent.com から取得し、
// 構成図SVGを生成して返す。READMEには画像URLを1行貼るだけ:
//
//   ![Architecture](https://<your-worker>.workers.dev/api/card?repo=owner/name)
//
// 外部依存なし（YAMLは下の簡易パーサ、アイコンは skillicons.dev から取得して
// base64でSVG内に埋め込む）。

const NW = 150, NH = 96, GX = 84, GY = 52, PAD = 44;
const INK = '#1e3a5f';

// ---------- 簡易YAMLパーサ ----------
// 対応範囲: トップレベルのスカラー（title等）と、リスト（groups/nodes/edges）。
// リスト項目はフロー形式マップ `- {id: api, col: 2}` と、
// ブロック形式 `- id: api` + 継続行 `  col: 2` の両方。
// 値は文字列 / 整数・小数 / true・false / クォート文字列。
// アンカー・複数行文字列・ネストしたリスト等は非対応。

function parseScalar(s) {
  s = s.trim();
  if (s === '') return '';
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (/^-?\d+$/.test(s)) return parseInt(s, 10);
  if (/^-?\d+\.\d+$/.test(s)) return parseFloat(s);
  return s;
}

// `{a: 1, b: "x, y"}` をオブジェクトに。クォート内のカンマ・コロンは無視する。
function parseFlowMap(s) {
  const inner = s.trim().replace(/^\{/, '').replace(/\}$/, '');
  const obj = {};
  let cur = '', quote = null;
  const parts = [];
  for (const ch of inner) {
    if (quote) {
      cur += ch;
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch; cur += ch;
    } else if (ch === ',') {
      parts.push(cur); cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur);
  for (const p of parts) {
    const i = p.indexOf(':');
    if (i < 0) continue;
    obj[p.slice(0, i).trim()] = parseScalar(p.slice(i + 1));
  }
  return obj;
}

export function parseYaml(text) {
  const cfg = {};
  let currentKey = null;   // 現在のトップレベルキー
  let currentItem = null;  // ブロック形式リスト項目の継続先
  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const indent = line.length - line.trimStart().length;
    const body = line.trim();

    if (indent === 0) {
      const i = body.indexOf(':');
      if (i < 0) continue;
      const key = body.slice(0, i).trim();
      const rest = body.slice(i + 1).trim();
      currentKey = key;
      currentItem = null;
      cfg[key] = rest === '' ? [] : parseScalar(rest);
      continue;
    }
    if (!currentKey || !Array.isArray(cfg[currentKey])) continue;

    if (body.startsWith('- ')) {
      const rest = body.slice(2).trim();
      if (rest.startsWith('{')) {
        cfg[currentKey].push(parseFlowMap(rest));
        currentItem = null;
      } else if (rest.includes(':')) {
        const i = rest.indexOf(':');
        currentItem = { [rest.slice(0, i).trim()]: parseScalar(rest.slice(i + 1)) };
        cfg[currentKey].push(currentItem);
      } else {
        cfg[currentKey].push(parseScalar(rest));
        currentItem = null;
      }
    } else if (currentItem && body.includes(':')) {
      const i = body.indexOf(':');
      currentItem[body.slice(0, i).trim()] = parseScalar(body.slice(i + 1));
    }
  }
  return cfg;
}

// ---------- SVG描画（render.py と同じジオメトリ） ----------

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// icons: { iconId: base64文字列 }（取得失敗したものは含めない）
export function renderSvg(cfg, icons = {}) {
  const nodeList = cfg.nodes || [];
  const nodes = Object.fromEntries(nodeList.map(n => [n.id, n]));
  const cols = Math.max(...nodeList.map(n => n.col || 0)) + 1;
  const rows = Math.max(...nodeList.map(n => n.row || 0)) + 1;
  const W = PAD * 2 + cols * NW + (cols - 1) * GX;
  const H = PAD * 2 + 40 + rows * NH + (rows - 1) * GY;
  const pos = n => [PAD + (n.col || 0) * (NW + GX), PAD + 40 + (n.row || 0) * (NH + GY)];

  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="sans-serif">`,
    `<rect width="${W}" height="${H}" rx="20" fill="#ffffff"/>`,
    `<text x="${PAD}" y="${PAD + 6}" fill="#111827" font-size="20" font-weight="700">${esc(cfg.title || '')}</text>`,
  ];

  for (const g of cfg.groups || []) {
    const ms = nodeList.filter(n => n.group === g.id);
    if (!ms.length) continue;
    const xs = ms.map(n => pos(n)[0]), ys = ms.map(n => pos(n)[1]);
    const x0 = Math.min(...xs) - 18, y0 = Math.min(...ys) - 34;
    const x1 = Math.max(...xs) + NW + 18, y1 = Math.max(...ys) + NH + 18;
    out.push(`<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="10" fill="none" stroke="${INK}" stroke-dasharray="5 4"/>`);
    out.push(`<text x="${x0 + 10}" y="${y0 + 20}" fill="${INK}" font-size="14" font-weight="700">${esc(g.label)}</text>`);
  }

  for (const e of cfg.edges || []) {
    const a = nodes[e.from], b = nodes[e.to];
    if (!a || !b) continue;
    const [ax, ay] = pos(a), [bx, by] = pos(b);
    let x1, y1, x2, y2;
    const G = 8; // ノードとの隙間
    if ((b.col || 0) > (a.col || 0))      { x1 = ax + NW + G; y1 = ay + NH / 2; x2 = bx - G;          y2 = by + NH / 2; }
    else if ((b.row || 0) < (a.row || 0)) { x1 = ax + NW / 2; y1 = ay - G;      x2 = bx + NW / 2;     y2 = by + NH + G; }
    else                                  { x1 = ax + NW / 2; y1 = ay + NH + G; x2 = bx + NW / 2;     y2 = by - G; }
    const m = e.both ? ' marker-start="url(#a)"' : '';
    const d = (y1 !== y2 && x1 !== x2)
      ? `M${x1} ${y1} H${(x1 + x2) / 2} V${y2} H${x2}`
      : `M${x1} ${y1} L${x2} ${y2}`;
    out.push(`<path d="${d}" fill="none" stroke="#7d8aa0" stroke-width="1.2" marker-end="url(#a)"${m}/>`);
  }

  for (const n of nodeList) {
    const [x, y] = pos(n);
    const dark = !n.group && (n.col || 0) === 0;
    const fill = dark ? '#16283f' : '#ffffff';
    const tc = dark ? '#ffffff' : '#111827';
    out.push(`<rect x="${x}" y="${y}" width="${NW}" height="${NH}" rx="8" fill="${fill}" stroke="${INK}" stroke-width="1.6"/>`);
    if (n.icon && icons[n.icon]) {
      // アイコン大きめ・上、文字は中央揃えで小さめ・下
      out.push(`<image x="${x + NW / 2 - 26}" y="${y + 12}" width="52" height="52" href="data:image/svg+xml;base64,${icons[n.icon]}"/>`);
      out.push(`<text x="${x + NW / 2}" y="${y + 84}" fill="${tc}" font-size="13" font-weight="600" text-anchor="middle">${esc(n.label)}</text>`);
    } else {
      out.push(`<text x="${x + NW / 2}" y="${y + NH / 2 + 5}" fill="${tc}" font-size="14" font-weight="600" text-anchor="middle">${esc(n.label)}</text>`);
    }
  }

  out.push(`<defs><marker id="a" markerWidth="7" markerHeight="7" refX="5.5" refY="3.5" orient="auto-start-reverse"><path d="M0 0 L7 3.5 L0 7 z" fill="#7d8aa0"/></marker></defs></svg>`);
  return out.join('\n');
}

function errorSvg(message) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="96" viewBox="0 0 640 96" font-family="sans-serif">`
    + `<rect width="640" height="96" rx="12" fill="#fef2f2" stroke="#fca5a5"/>`
    + `<text x="24" y="42" fill="#991b1b" font-size="16" font-weight="700">stack-viz error</text>`
    + `<text x="24" y="68" fill="#7f1d1d" font-size="13">${esc(message)}</text></svg>`;
}

function svgResponse(svg, cacheSeconds) {
  return new Response(svg, {
    headers: {
      'content-type': 'image/svg+xml; charset=utf-8',
      'cache-control': cacheSeconds > 0 ? `public, max-age=${cacheSeconds}` : 'no-store',
    },
  });
}

// ---------- アイコン取得 ----------

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

async function fetchIcons(cfg) {
  const ids = [...new Set((cfg.nodes || []).map(n => n.icon).filter(Boolean))];
  const icons = {};
  await Promise.all(ids.map(async id => {
    if (!/^[a-z0-9-]+$/i.test(id)) return;
    try {
      const res = await fetch(`https://skillicons.dev/icons?i=${encodeURIComponent(id)}`);
      if (res.ok) icons[id] = toBase64(await res.arrayBuffer());
    } catch { /* アイコンなしで描画を続行 */ }
  }));
  return icons;
}

// ---------- Worker本体 ----------

export default {
  async fetch(req) {
    const u = new URL(req.url);
    if (u.pathname !== '/api/card') {
      return new Response('stack-viz: GET /api/card?repo=owner/name', { status: 404 });
    }
    const repo = u.searchParams.get('repo') || '';
    const branch = u.searchParams.get('branch') || 'main';
    const path = u.searchParams.get('path') || 'stack.yaml';
    // READMEに貼る画像なので、エラーも画像として返して原因が見えるようにする
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
      return svgResponse(errorSvg('repo must be owner/name'), 0);
    }
    if (branch.includes('..') || path.includes('..') || path.startsWith('/')) {
      return svgResponse(errorSvg('invalid branch/path'), 0);
    }
    const raw = `https://raw.githubusercontent.com/${repo}/${branch}/`
      + path.split('/').map(encodeURIComponent).join('/');
    let yamlText;
    try {
      const res = await fetch(raw);
      if (!res.ok) return svgResponse(errorSvg(`stack.yaml not found: ${repo}@${branch}/${path}`), 0);
      yamlText = await res.text();
    } catch {
      return svgResponse(errorSvg(`failed to fetch ${repo}@${branch}/${path}`), 0);
    }
    try {
      const cfg = parseYaml(yamlText);
      if (!Array.isArray(cfg.nodes) || !cfg.nodes.length) {
        return svgResponse(errorSvg('stack.yaml has no nodes'), 0);
      }
      const icons = await fetchIcons(cfg);
      return svgResponse(renderSvg(cfg, icons), 300);
    } catch (e) {
      return svgResponse(errorSvg(`render failed: ${e.message}`), 0);
    }
  },
};
