/**
 * Escapes a string for use in XML text or an attribute value.
 * Also drops characters that are illegal in XML 1.0, which otherwise make a
 * sitemap fail to parse at all.
 */
export function escapeXml(value: string): string {
  const cleaned = stripInvalidXmlChars(value);
  let out = '';
  for (const char of cleaned) {
    switch (char) {
      case '&':
        out += '&amp;';
        break;
      case '<':
        out += '&lt;';
        break;
      case '>':
        out += '&gt;';
        break;
      case '"':
        out += '&quot;';
        break;
      case "'":
        out += '&apos;';
        break;
      default:
        out += char;
    }
  }
  return out;
}

/** XML 1.0 allows tabs, newlines, CR and everything above U+001F. */
function stripInvalidXmlChars(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '');
}

/** Escapes a string for HTML text or a double-quoted HTML attribute. */
export function escapeHtml(value: string): string {
  return escapeXml(value).replace(/\r?\n/g, ' ');
}

export interface XmlElement {
  name: string;
  /** Text content. Ignored when `children` is set. */
  text?: string;
  attributes?: Record<string, string>;
  children?: XmlElement[];
}

/**
 * Renders elements with optional indentation. Attribute values and text are
 * escaped here, so callers pass raw strings.
 */
export function renderXml(elements: XmlElement[], pretty = true, depth = 0): string {
  const pad = pretty ? '  '.repeat(depth) : '';
  const nl = pretty ? '\n' : '';
  return elements
    .map((element) => {
      const attributes = element.attributes ?? {};
      const attributeText = Object.entries(attributes)
        .map(([key, value]) => ` ${key}="${escapeXml(value)}"`)
        .join('');
      const open = `<${element.name}${attributeText}`;
      if (element.children && element.children.length > 0) {
        return `${pad}${open}>${nl}${renderXml(element.children, pretty, depth + 1)}${pad}</${element.name}>${nl}`;
      }
      if (element.text !== undefined) {
        return `${pad}${open}>${escapeXml(element.text)}</${element.name}>${nl}`;
      }
      return `${pad}${open}/>${nl}`;
    })
    .join('');
}

export function el(name: string, text?: string, children?: XmlElement[], attributes?: Record<string, string>): XmlElement {
  const node: XmlElement = { name };
  if (text !== undefined) node.text = text;
  if (children) node.children = children;
  if (attributes) node.attributes = attributes;
  return node;
}
