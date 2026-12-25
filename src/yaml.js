// Minimal YAML parser for stack.yaml (no dependencies)
//
// Supports:
//   - top-level scalars       title: foo
//   - top-level lists         nodes: / groups: / edges:
//   - flow items              - {id: api, col: 2}  (also wrapped over lines, as Prettier does)
//   - block items             - id: api
//                               col: 2
//   - strings, ints, floats, true/false, quoted strings
//   - # comment lines
//
// Not supported: anchors, multi-line strings, nesting, trailing comments

export function parseYaml(text) {
  const cfg = {};
  let listKey = null; // current top-level key
  let blockItem = null; // block item that following lines add to
  let flow = null; // unclosed flow item spanning lines

  for (const rawLine of text.split("\n")) {
    const line = rawLine.replace(/\r$/, "");
    const body = line.trim();
    if (body === "" || body.startsWith("#")) continue;

    // continuation of a multi-line flow item
    if (flow !== null) {
      flow += " " + body;
      if (body.endsWith("}")) {
        cfg[listKey].push(parseFlowMap(flow));
        flow = null;
      }
      continue;
    }

    const indent = line.length - line.trimStart().length;

    // top-level key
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

    // new list item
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

    // continuation of a block item
    const kv = splitKeyValue(body);
    if (blockItem && kv) {
      blockItem[kv.key] = parseScalar(kv.value);
    }
  }

  return cfg;
}

// `{a: 1, b: "x, y"}` -> { a: 1, b: 'x, y' }
// Commas inside quotes don't split.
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

// Split at the first `:`; null if none.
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
