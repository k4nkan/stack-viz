// skillicons.dev からアイコンSVGを取得し、base64で返す。
// 取得に失敗したアイコンは結果に含めない（そのノードは文字だけで描かれる）。

const ICON_URL = 'https://skillicons.dev/icons?i=';

/** @returns {Promise<Record<string, string>>} { アイコンID: base64 SVG } */
export async function fetchIcons(nodes) {
  const ids = [...new Set(nodes.map(n => n.icon).filter(Boolean))]
    .filter(id => /^[a-z0-9-]+$/i.test(id));

  const icons = {};
  await Promise.all(ids.map(async id => {
    try {
      const res = await fetch(ICON_URL + encodeURIComponent(id));
      if (res.ok) {
        icons[id] = toBase64(await res.arrayBuffer());
      } else {
        console.warn({ event: 'icon_error', icon: id, status: res.status });
      }
    } catch (e) {
      // アイコンなしで描画を続ける
      console.warn({ event: 'icon_error', icon: id, error: String(e) });
    }
  }));
  return icons;
}

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const CHUNK = 0x8000; // String.fromCharCode の引数上限を避ける
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}
