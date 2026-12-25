// stack.yaml 用の最小 YAML パーサ（外部依存なし）
//
// 対応:
//   - トップレベルのスカラー        title: foo
//   - トップレベルのリスト          nodes: / groups: / edges:
//   - リスト項目（フロー形式）      - {id: api, col: 2}
//                                   （Prettier が折り返した複数行の { } も可）
//   - リスト項目（ブロック形式）    - id: api
//                                     col: 2
//   - 値: 文字列 / 整数 / 小数 / true・false / クォート文字列
//   - # で始まるコメント行
//
// 非対応: アンカー、複数行文字列、ネストしたリスト・マップ、行末コメント

export function parseYaml(text) {
  const cfg = {};
  let listKey = null; // 今どのトップレベルキーの中にいるか
  let blockItem = null; // ブロック形式の項目で、続く行の書き込み先
  let flow = null; // 閉じていないフロー形式の項目（複数行にまたがる途中）

  for (const rawLine of text.split("\n")) {
    const line = rawLine.replace(/\r$/, "");
    const body = line.trim();
    if (body === "" || body.startsWith("#")) continue;

    // 複数行にまたがるフロー形式の項目の続き
    if (flow !== null) {
      flow += " " + body;
      if (body.endsWith("}")) {
        cfg[listKey].push(parseFlowMap(flow));
        flow = null;
      }
      continue;
    }

    const indent = line.length - line.trimStart().length;

    // トップレベルのキー
    if (indent === 0) {
      const kv = splitKeyValue(body);
      if (!kv) continue;
      listKey = kv.key;
      blockItem = null;
      cfg[kv.key] = kv.value === "" ? [] : parseScalar(kv.value);
      continue;
    }

    const list = cfg[listKey];
    if (!Array.isArray(list)) continue;

    // 新しいリスト項目
    if (body.startsWith("- ")) {
      const rest = body.slice(2).trim();
      const kv = splitKeyValue(rest);
      if (rest.startsWith("{")) {
        blockItem = null;
        if (rest.endsWith("}")) list.push(parseFlowMap(rest));
        else flow = rest;
      } else if (kv) {
        blockItem = { [kv.key]: parseScalar(kv.value) };
        list.push(blockItem);
      } else {
        list.push(parseScalar(rest));
        blockItem = null;
      }
      continue;
    }

    // ブロック形式の項目の続き
    const kv = splitKeyValue(body);
    if (blockItem && kv) {
      blockItem[kv.key] = parseScalar(kv.value);
    }
  }

  return cfg;
}

// `{a: 1, b: "x, y"}` → { a: 1, b: 'x, y' }
// クォート内のカンマでは区切らない。
function parseFlowMap(text) {
  const inner = text.trim().replace(/^\{/, "").replace(/\}$/, "");
  const obj = {};
  for (const pair of splitOutsideQuotes(inner, ",")) {
    const kv = splitKeyValue(pair);
    if (kv) obj[kv.key] = parseScalar(kv.value);
  }
  return obj;
}

function splitOutsideQuotes(text, sep) {
  const parts = [];
  let cur = "";
  let quote = null;
  for (const ch of text) {
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === sep) {
      parts.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

// 最初の `:` で key と value に分ける。`:` がなければ null。
function splitKeyValue(text) {
  const i = text.indexOf(":");
  if (i < 0) return null;
  return { key: text.slice(0, i).trim(), value: text.slice(i + 1).trim() };
}

function parseScalar(raw) {
  const s = raw.trim();
  if (s === "") return "";

  const quoted =
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"));
  if (quoted) return s.slice(1, -1);

  if (s === "true") return true;
  if (s === "false") return false;
  if (/^-?\d+$/.test(s)) return parseInt(s, 10);
  if (/^-?\d+\.\d+$/.test(s)) return parseFloat(s);
  return s;
}
