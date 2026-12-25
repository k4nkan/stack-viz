// Renders a local stack.yaml to SVG with the Worker's code.
//
//   node scripts/render.mjs [input=stack.yaml] [output=stack.svg]

import { readFileSync, writeFileSync } from "node:fs";
import { parseYaml } from "../src/yaml.js";
import { renderSvg } from "../src/render.js";
import { fetchIcons } from "../src/icons.js";

const [input = "stack.yaml", output = "stack.svg"] = process.argv.slice(2);

const cfg = parseYaml(readFileSync(input, "utf8"));
const icons = await fetchIcons(cfg.nodes || []);
writeFileSync(output, renderSvg(cfg, icons));
console.log(`wrote ${output}`);
