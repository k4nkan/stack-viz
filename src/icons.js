// ノードのアイコンを取得し、base64 で返す。
// 取得に失敗したアイコンは結果に含めない（そのノードは文字だけで描かれる）。
//
//   icon: go               → skillicons.dev（角丸タイル付きのアイコン）
//   icon: logos:slack-icon → Iconify（約60万個。https://icon-sets.iconify.design で検索）

const SKILLICONS_URL = 'https://skillicons.dev/icons?i=';
const ICONIFY_URL = 'https://api.iconify.design/';

const SKILLICON_ID = /^[a-z0-9-]+$/i;
const ICONIFY_ID = /^[a-z0-9-]+:[a-z0-9-]+$/i;

/** @returns {Promise<Record<string, {base64: string, framed: boolean}>>} */
export async function fetchIcons(nodes) {
  const ids = [...new Set(nodes.map(n => n.icon).filter(Boolean))];
  const icons = {};
  await Promise.all(ids.map(async id => {
    try {
      const icon = await fetchIcon(String(id));
      if (icon) icons[id] = icon;
    } catch (e) {
      // アイコンなしで描画を続ける
      console.warn({ event: 'icon_error', icon: id, error: String(e) });
    }
  }));
  return icons;
}

async function fetchIcon(id) {
  if (ICONIFY_ID.test(id)) {
    const [set, name] = id.split(':');
    const svg = await fetchSvg(id, `${ICONIFY_URL}${set}/${name}.svg`);
    // skillicons のタイルと見た目を揃えるため、タイルに載せて描く
    return svg && { base64: toBase64(svg), framed: true };
  }
  if (SKILLICON_ID.test(id)) {
    const svg = await fetchSvg(id, SKILLICONS_URL + encodeURIComponent(id));
    // skillicons は存在しない ID にも 200 で中身が "undefined" の SVG を返す
    if (svg && /<g[^>]*>\s*undefined\s*<\/g>/.test(svg)) {
      console.warn({ event: 'icon_error', icon: id, error: 'unknown skillicons id' });
      return null;
    }
    return svg && { base64: toBase64(svg), framed: false };
  }
  console.warn({ event: 'icon_error', icon: id, error: 'invalid icon id' });
  return null;
}

async function fetchSvg(id, url) {
  const res = await fetch(url);
  if (!res.ok) {
    console.warn({ event: 'icon_error', icon: id, status: res.status });
    return null;
  }
  return res.text();
}

function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  const CHUNK = 0x8000; // String.fromCharCode の引数上限を避ける
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}
