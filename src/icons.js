// Fetches node icons as base64. Failed icons are left out (text-only node).
//
//   icon: go               -> skillicons.dev
//   icon: logos:slack-icon -> Iconify (search at https://icon-sets.iconify.design)
//   no icon                -> guessed from the label for people and devices
//   icon: none             -> no icon

const SKILLICONS_URL = "https://skillicons.dev/icons?i=";
const ICONIFY_URL = "https://api.iconify.design/";
const ICONIFY_COLOR = "#1e3a5f"; // color for monochrome icons (matches node borders)

const SKILLICON_ID = /^[a-z0-9-]+$/i;
const ICONIFY_ID = /^[a-z0-9-]+:[a-z0-9-]+$/i;

// Icons for nodes without `icon`: first match wins, tested on the lowercased label and id.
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

/** Icon id for a node: explicit, guessed from the label, or null */
export function iconIdFor(node) {
  if (node.icon === "none") return null;
  if (node.icon) return String(node.icon);
  const label = String(node.label ?? "").toLowerCase();
  const id = String(node.id ?? "").toLowerCase();
  return GUESSES.find(([re]) => re.test(label) || re.test(id))?.[1] ?? null;
}

/** @returns {Promise<Record<string, {base64: string, framed: boolean}>>} node id -> icon */
export async function fetchIcons(nodes) {
  const ids = [...new Set(nodes.map(iconIdFor).filter(Boolean))];
  const byIconId = {};
  await Promise.all(
    ids.map(async (id) => {
      try {
        const icon = await fetchIcon(id);
        if (icon) byIconId[id] = icon;
      } catch (e) {
        // keep rendering without it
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
    // drawn on a tile to match skillicons
    return svg && { base64: toBase64(svg), framed: true };
  }
  if (SKILLICON_ID.test(id)) {
    const svg = await fetchSvg(id, SKILLICONS_URL + encodeURIComponent(id));
    // skillicons answers unknown ids with 200 and an "undefined" SVG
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
  const CHUNK = 0x8000; // stay under String.fromCharCode's argument limit
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}
