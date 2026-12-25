// ノードのアイコンを取得し、base64 で返す。
// 取得に失敗したアイコンは結果に含めない（そのノードは文字だけで描かれる）。
//
//   icon: go               → skillicons.dev（角丸タイル付きのアイコン）
//   icon: logos:slack-icon → Iconify（約60万個。https://icon-sets.iconify.design で検索）
//   icon なし              → ラベルが人や端末（ゲスト・管理者・スマホなど）なら、それらしいアイコン
//   icon: none             → アイコンなし

const SKILLICONS_URL = "https://skillicons.dev/icons?i=";
const ICONIFY_URL = "https://api.iconify.design/";
const ICONIFY_COLOR = "#1e3a5f"; // 単色アイコンの色（ノード枠と同じ。カラーのロゴには影響しない）

const SKILLICON_ID = /^[a-z0-9-]+$/i;
const ICONIFY_ID = /^[a-z0-9-]+:[a-z0-9-]+$/i;

// icon を書いていないノードに付けるアイコン（上から順に、最初に当てはまったもの）。
// ラベルと id を小文字にしてから照合する。
const GUESSES = [
  [
    /\b(users|participants|members|team|audience)\b|参加者|メンバー|みんな|チーム|観客|視聴者/,
    "lucide:users",
  ],
  [
    /\b(admin|administrator|operator|owner)\b|管理者|運営|オーナー/,
    "lucide:user-cog",
  ],
  [
    /^(me|i)$|\b(user|guest|visitor|customer|developer)\b|ユーザー|利用者|自分|ゲスト|顧客|開発者/,
    "lucide:user",
  ],
  [
    /\b(phone|smartphone|mobile|iphone|android)\b|スマホ|携帯|スマートフォン/,
    "lucide:smartphone",
  ],
  [
    /\b(host|pc|mac|laptop|desktop|machine|computer)\b|ホスト|マシン|パソコン|端末/,
    "lucide:monitor",
  ],
  [/\b(client|browser)\b|クライアント|ブラウザ/, "lucide:app-window"],
  [/\b(camera|webcam)\b|カメラ/, "lucide:camera"],
];

/** ノードに使うアイコン ID（書かれていなければラベルから推測。それもなければ null） */
export function iconIdFor(node) {
  if (node.icon === "none") return null;
  if (node.icon) return String(node.icon);
  const label = String(node.label ?? "").toLowerCase();
  const id = String(node.id ?? "").toLowerCase();
  return GUESSES.find(([re]) => re.test(label) || re.test(id))?.[1] ?? null;
}

/** @returns {Promise<Record<string, {base64: string, framed: boolean}>>} ノード ID → アイコン */
export async function fetchIcons(nodes) {
  const ids = [...new Set(nodes.map(iconIdFor).filter(Boolean))];
  const byIconId = {};
  await Promise.all(
    ids.map(async (id) => {
      try {
        const icon = await fetchIcon(id);
        if (icon) byIconId[id] = icon;
      } catch (e) {
        // アイコンなしで描画を続ける
        console.warn({ event: "icon_error", icon: id, error: String(e) });
      }
    }),
  );

  const icons = {};
  for (const node of nodes) {
    const icon = byIconId[iconIdFor(node)];
    if (icon) icons[node.id] = icon;
  }
  return icons;
}

async function fetchIcon(id) {
  if (ICONIFY_ID.test(id)) {
    const [set, name] = id.split(":");
    const svg = await fetchSvg(
      id,
      `${ICONIFY_URL}${set}/${name}.svg?color=${encodeURIComponent(ICONIFY_COLOR)}`,
    );
    // skillicons のタイルと見た目を揃えるため、タイルに載せて描く
    return svg && { base64: toBase64(svg), framed: true };
  }
  if (SKILLICON_ID.test(id)) {
    const svg = await fetchSvg(id, SKILLICONS_URL + encodeURIComponent(id));
    // skillicons は存在しない ID にも 200 で中身が "undefined" の SVG を返す
    if (svg && /<g[^>]*>\s*undefined\s*<\/g>/.test(svg)) {
      console.warn({
        event: "icon_error",
        icon: id,
        error: "unknown skillicons id",
      });
      return null;
    }
    return svg && { base64: toBase64(svg), framed: false };
  }
  console.warn({ event: "icon_error", icon: id, error: "invalid icon id" });
  return null;
}

async function fetchSvg(id, url) {
  const res = await fetch(url);
  if (!res.ok) {
    console.warn({ event: "icon_error", icon: id, status: res.status });
    return null;
  }
  return res.text();
}

function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  const CHUNK = 0x8000; // String.fromCharCode の引数上限を避ける
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}
