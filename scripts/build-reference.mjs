import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const schemasDir = resolve(root, 'src/lib/schemas');

const CONFIG_DOC_URL = 'https://opencode.ai/v2/docs/config';
const CLI_DOC_URL = 'https://opencode.ai/v2/docs/cli/config';

// Top-level schema key -> real heading id in the docs HTML.
const CONFIG_SECTIONS = {
  $schema: 'schema',
  shell: 'shell',
  model: 'model',
  default_agent: 'agent',
  update: 'updates',
  autoupdate: 'updates',
  username: 'username',
  permissions: 'permissions',
  policies: 'policies',
  agents: 'agents',
  snapshots: 'snapshots',
  snapshot: 'snapshots',
  watcher: 'watcher',
  formatter: 'formatter',
  media: 'media',
  attachment: 'media',
  tool_output: 'output',
  mcp: 'mcp',
  compaction: 'compaction',
  warming: 'warming',
  skills: 'skills',
  commands: 'commands',
  command: 'commands',
  instructions: 'instructions',
  references: 'references',
  reference: 'references',
  websearch: 'search',
  plugins: 'plugins',
  plugin: 'plugins',
  worktree: 'worktrees',
  providers: 'providers',
  provider: 'providers',
  disabled_providers: 'providers',
  enabled_providers: 'providers',
  experimental: 'experimental',
  subagent_depth: 'subagent-depth',
  small_model: 'model',
  permission: 'permissions',
  mode: 'agents',
  agent: 'agent',
};

// Top-level CLI schema key -> real heading id in the docs HTML.
const CLI_SECTIONS = {
  theme: 'appearance',
  animations: 'appearance',
  cursor: 'appearance',
  mouse: 'input',
  scroll: 'input',
  prompt: 'input',
  session: 'sessions',
  tabs: 'tabs',
  diffs: 'diffs',
  attention: 'alerts',
  highlights: 'alerts',
  terminal: 'terminal',
  mini: 'mini',
  keybinds: 'keybinds',
  leader: 'keybinds',
  plugins: 'plugins',
  debug: 'debug-and-experimental',
  experimental: 'debug-and-experimental',
};

function decodeEntities(text) {
  const named = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
    copy: '\u00a9',
    hellip: '\u2026',
    lsquo: '\u2018',
    rsquo: '\u2019',
    ldquo: '\u201c',
    rdquo: '\u201d',
    ndash: '\u2013',
    mdash: '\u2014',
  };
  return text.replace(/&(#x?[0-9a-f]+|[a-z][a-z0-9]+);/gi, (match, entity) => {
    if (entity[0] === '#') {
      const hex = entity[1].toLowerCase() === 'x';
      const value = hex ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isFinite(value) ? String.fromCodePoint(value) : match;
    }
    const key = entity.toLowerCase();
    return Object.prototype.hasOwnProperty.call(named, key) ? named[key] : match;
  });
}

function stripHtmlNoise(html) {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, '')
    .replace(/<div[^>]*\bdata-slot="code-head"[^>]*>[\s\S]*?<\/div>/gi, '')
    .replace(/<button\b[\s\S]*?<\/button>/gi, '')
    .replace(
      /<span[^>]*\bdata-slot="(?:heading-copied|sr-only)"[^>]*>[\s\S]*?<\/span>/gi,
      '',
    );
}

function htmlToText(html) {
  let text = stripHtmlNoise(html);

  // Navigation/footer is outside the article body.
  const footer = text.search(/<footer\b/i);
  if (footer !== -1) text = text.slice(0, footer);

  const codeBlocks = [];
  text = text.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_match, inner) => {
    let code = inner.replace(/<[^>]+>/g, '');
    code = decodeEntities(code).replace(/\r\n/g, '\n').replace(/^\n+|\n+$/g, '');
    codeBlocks.push(code);
    return `\n@@CODE_BLOCK_${codeBlocks.length - 1}@@\n`;
  });

  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<\/t[dh]>/gi, ' ');
  text = text.replace(
    /<\/?(?:p|div|section|article|h[1-6]|ul|ol|li|table|thead|tbody|tfoot|tr|pre|blockquote|details|summary|dl|dt|dd)\b[^>]*>/gi,
    '\n',
  );
  text = text.replace(/<[^>]+>/g, '');
  text = decodeEntities(text);
  text = text.replace(/\r/g, '');
  text = text.replace(/[ \t\f\v]+/g, ' ');
  text = text.replace(/ *\n */g, '\n');

  text = text.replace(/@@CODE_BLOCK_(\d+)@@/g, (_match, index) => {
    return `\n${codeBlocks[Number(index)]}\n`;
  });

  text = text.replace(/\n{3,}/g, '\n\n').trim();
  return text;
}

function parseSections(html, baseUrl) {
  const headingRe = /<h([1-3])\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/gi;
  const matches = [...html.matchAll(headingRe)].map((match) => ({
    level: Number(match[1]),
    id: match[2],
    inner: match[3],
    start: match.index,
    end: match.index + match[0].length,
  }));

  const sections = {};
  for (let index = 0; index < matches.length; index += 1) {
    const heading = matches[index];
    let end = html.length;
    for (let next = index + 1; next < matches.length; next += 1) {
      if (matches[next].level <= heading.level) {
        end = matches[next].start;
        break;
      }
    }
    const title = decodeEntities(heading.inner.replace(/<[^>]+>/g, ''))
      .replace(/\s+/g, ' ')
      .trim();
    const body = html.slice(heading.end, end);
    sections[heading.id] = {
      title,
      url: `${baseUrl}#${heading.id}`,
      text: htmlToText(body),
    };
  }
  return sections;
}

function deref(node, defs, activeRefs = new Set(), overrides = {}) {
  if (
    !node ||
    typeof node !== 'object' ||
    typeof node.$ref !== 'string' ||
    !node.$ref.startsWith('#/$defs/')
  ) {
    const merged = node && typeof node === 'object' ? { ...node, ...overrides } : {};
    return { node: merged, activeRefs };
  }

  const name = node.$ref.slice('#/$defs/'.length);
  const target = defs[name];
  if (!target || activeRefs.has(name)) {
    const { $ref, ...siblings } = node;
    return { node: { ...siblings, ...overrides }, activeRefs };
  }

  const { $ref, ...siblings } = node;
  const nextActive = new Set(activeRefs);
  nextActive.add(name);
  const nextOverrides = { ...siblings, ...overrides };
  return deref(target, defs, nextActive, nextOverrides);
}

function nodeTypes(node) {
  if (typeof node.type === 'string') return [node.type];
  if (Array.isArray(node.type)) return node.type.filter((value) => typeof value === 'string');
  if (node.properties || node.additionalProperties || node.patternProperties) return ['object'];
  if (node.items || node.prefixItems) return ['array'];
  return [];
}

function addUnique(list, value) {
  const key = JSON.stringify(value);
  if (!list.some((item) => JSON.stringify(item) === key)) list.push(value);
}

function registerField(fields, node, path, section, deprecated) {
  if (!path) return;
  let field = fields[path];
  if (!field) {
    field = {
      type: '',
      deprecated: false,
      description: '',
      enum: [],
      default: null,
      examples: [],
      section: section ?? null,
    };
    fields[path] = field;
  }

  const description = typeof node.description === 'string' ? node.description : '';
  if (!field.description && description) field.description = description;
  if (deprecated) field.deprecated = true;
  if (field.section == null && section != null) field.section = section;

  const types = field.type ? field.type.split(' | ') : [];
  for (const type of nodeTypes(node)) {
    if (!types.includes(type)) types.push(type);
  }
  field.type = types.join(' | ');

  if (Array.isArray(node.enum)) {
    for (const value of node.enum) addUnique(field.enum, value);
  }
  if (Array.isArray(node.examples)) {
    for (const value of node.examples) addUnique(field.examples, value);
  }
  if (Object.prototype.hasOwnProperty.call(node, 'default') && node.default !== null) {
    if (field.default === null) field.default = node.default;
  }
}

function walk(fields, defs, node, path, section, inheritedDeprecated, activeRefs) {
  if (!node || typeof node !== 'object') return;
  const { node: resolved, activeRefs: nextActive } = deref(node, defs, activeRefs);
  const deprecated = inheritedDeprecated || resolved.deprecated === true;
  registerField(fields, resolved, path, section, deprecated);

  const join = (key) => (path ? `${path}.${key}` : key);

  if (resolved.properties && typeof resolved.properties === 'object') {
    for (const [key, child] of Object.entries(resolved.properties)) {
      walk(fields, defs, child, join(key), section, deprecated, nextActive);
    }
  }

  if (
    resolved.additionalProperties &&
    typeof resolved.additionalProperties === 'object' &&
    !Array.isArray(resolved.additionalProperties)
  ) {
    walk(fields, defs, resolved.additionalProperties, join('*'), section, deprecated, nextActive);
  }

  if (resolved.items && typeof resolved.items === 'object') {
    if (Array.isArray(resolved.items)) {
      for (const item of resolved.items) {
        walk(fields, defs, item, join('*'), section, deprecated, nextActive);
      }
    } else {
      walk(fields, defs, resolved.items, join('*'), section, deprecated, nextActive);
    }
  }

  if (Array.isArray(resolved.prefixItems)) {
    for (const item of resolved.prefixItems) {
      walk(fields, defs, item, join('*'), section, deprecated, nextActive);
    }
  }

  for (const combinator of ['anyOf', 'oneOf', 'allOf']) {
    if (Array.isArray(resolved[combinator])) {
      for (const variant of resolved[combinator]) {
        walk(fields, defs, variant, path, section, deprecated, nextActive);
      }
    }
  }
}

function buildReference(kind, schema, sections, sectionMap) {
  for (const [key, anchor] of Object.entries(sectionMap)) {
    if (!sections[anchor]) {
      throw new Error(`${kind}: top-level key "${key}" maps to missing docs anchor "${anchor}"`);
    }
  }

  const defs = schema.$defs ?? {};
  const root = deref(schema, defs).node;
  const fields = {};

  for (const [key, child] of Object.entries(root.properties ?? {})) {
    const section = sectionMap[key] ?? null;
    walk(fields, defs, child, key, section, false, new Set());
  }

  const sortedFields = Object.fromEntries(
    Object.entries(fields).sort(([a], [b]) => a.localeCompare(b)),
  );
  const sortedSections = Object.fromEntries(
    Object.entries(sections).sort(([a], [b]) => a.localeCompare(b)),
  );

  return { sections: sortedSections, fields: sortedFields };
}

async function fetchHtml(url) {
  const response = await fetch(url, {
    headers: { 'user-agent': 'opencode-settings-ui reference builder' },
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status} ${response.statusText}`);
  }
  return response.text();
}

function reportCoverage(kind, reference) {
  const fields = Object.values(reference.fields);
  const withDescription = fields.filter((field) => field.description.trim() !== '');
  const withSectionText = fields.filter((field) => {
    if (!field.section) return false;
    const section = reference.sections[field.section];
    return Boolean(section && section.text.trim() !== '');
  });
  const withNone = fields.filter((field) => {
    const hasDescription = field.description.trim() !== '';
    const section = field.section ? reference.sections[field.section] : null;
    const hasSectionText = Boolean(section && section.text.trim() !== '');
    return !hasDescription && !hasSectionText;
  });

  console.log(`${kind}: ${fields.length} fields total`);
  console.log(`${kind}: ${withDescription.length} fields with schema description`);
  console.log(`${kind}: ${withSectionText.length} fields whose parent section has docs text`);
  console.log(`${kind}: ${withNone.length} fields with none`);
}

async function main() {
  const configSchema = JSON.parse(await readFile(resolve(schemasDir, 'config.json'), 'utf8'));
  const cliSchema = JSON.parse(await readFile(resolve(schemasDir, 'cli.json'), 'utf8'));

  const [configHtml, cliHtml] = await Promise.all([
    fetchHtml(CONFIG_DOC_URL),
    fetchHtml(CLI_DOC_URL),
  ]);

  const configSections = parseSections(configHtml, CONFIG_DOC_URL);
  const cliSections = parseSections(cliHtml, CLI_DOC_URL);

  const referenceConfig = buildReference('config', configSchema, configSections, CONFIG_SECTIONS);
  const referenceCli = buildReference('cli', cliSchema, cliSections, CLI_SECTIONS);

  await writeFile(
    resolve(root, 'src/lib/reference-config.json'),
    `${JSON.stringify(referenceConfig, null, 2)}\n`,
  );
  await writeFile(
    resolve(root, 'src/lib/reference-cli.json'),
    `${JSON.stringify(referenceCli, null, 2)}\n`,
  );

  reportCoverage('config', referenceConfig);
  reportCoverage('cli', referenceCli);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
