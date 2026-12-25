// stack-viz — Cloudflare Worker エントリ
//
//   GET /api/card?repo=owner/name[&branch=main][&path=stack.yaml]
//
// 指定リポジトリの stack.yaml を GitHub から取得し、構成図 SVG を返す。

import { parseYaml } from "./yaml.js";
import { renderSvg, renderErrorSvg } from "./render.js";
import { fetchIcons } from "./icons.js";

const CACHE_SECONDS = 300;

export default {
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname !== "/api/card") {
      return new Response("stack-viz: GET /api/card?repo=owner/name", {
        status: 404,
      });
    }

    const repo = url.searchParams.get("repo") || "";
    const branch = url.searchParams.get("branch") || "main";
    const path = url.searchParams.get("path") || "stack.yaml";

    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
      return errorResponse("repo must be owner/name", { repo });
    }
    if (branch.includes("..") || path.includes("..") || path.startsWith("/")) {
      return errorResponse("invalid branch/path", { repo, branch, path });
    }

    const where = `${repo}@${branch}/${path}`;
    let yamlText;
    try {
      const res = await fetch(rawGitHubUrl(repo, branch, path));
      if (!res.ok)
        return errorResponse(`stack.yaml not found: ${where}`, {
          status: res.status,
        });
      yamlText = await res.text();
    } catch (e) {
      return errorResponse(`failed to fetch ${where}`, { error: String(e) });
    }

    try {
      const cfg = parseYaml(yamlText);
      if (!Array.isArray(cfg.nodes) || !cfg.nodes.length) {
        return errorResponse("stack.yaml has no nodes", { where });
      }
      const icons = await fetchIcons(cfg.nodes);
      return svgResponse(renderSvg(cfg, icons), CACHE_SECONDS);
    } catch (e) {
      return errorResponse(`render failed: ${e.message}`, {
        where,
        stack: e.stack,
      });
    }
  },
};

function rawGitHubUrl(repo, branch, path) {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  return `https://raw.githubusercontent.com/${repo}/${branch}/${encodedPath}`;
}

// README 上で壊れた画像アイコンにならないよう、エラーも SVG で返す。
// 同じ内容を Workers Logs にも残す（detail は検索用の追加情報）。
function errorResponse(message, detail = {}) {
  console.warn({ event: "card_error", message, ...detail });
  return svgResponse(renderErrorSvg(message), 0);
}

function svgResponse(svg, cacheSeconds) {
  return new Response(svg, {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control":
        cacheSeconds > 0 ? `public, max-age=${cacheSeconds}` : "no-store",
    },
  });
}
