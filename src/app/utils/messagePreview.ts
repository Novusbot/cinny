/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import parse from 'html-dom-parser';
import { ChildNode, isText } from 'domhandler';

const MAX_FORMATTED_BODY_LENGTH = 100_000;

/** Tags whose entire subtree is hidden from the preview. */
const SKIPPED_TAGS = new Set([
  'script',
  'style',
  'textarea',
  'option',
  'noscript',
  'mx-reply',
  'template',
  'head',
  'title',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'noembed',
  'noframes',
  'xmp',
  'plaintext',
]);

/** Tags that separate adjacent text so words do not get glued together. */
const BLOCK_BOUNDARY_TAGS = new Set([
  'br',
  'p',
  'div',
  'li',
  'ul',
  'ol',
  'blockquote',
  'pre',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'tr',
  'td',
  'th',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'caption',
  'details',
  'summary',
  'hr',
  'dl',
  'dt',
  'dd',
  'figure',
  'figcaption',
  'section',
  'article',
  'header',
  'footer',
  'main',
  'aside',
  'nav',
  'address',
  'form',
  'fieldset',
  'legend',
  'body',
  'dialog',
  'hgroup',
  'menu',
  'html',
  'center',
  'search',
]);

const getElementName = (node: ChildNode): string | undefined => {
  if ('name' in node && typeof node.name === 'string') {
    return node.name.toLowerCase();
  }
  return undefined;
};

const pushChildren = (node: ChildNode, stack: ChildNode[]): void => {
  if (!('children' in node) || !Array.isArray(node.children)) return;

  const { children } = node;
  // Push in reverse so the explicit stack pops them in document order.
  for (let index = children.length - 1; index >= 0; index -= 1) {
    stack.push(children[index]);
  }
};

const getImageAlt = (node: ChildNode): string | undefined => {
  if (!('attribs' in node)) return undefined;

  const { attribs } = node;
  const { alt } = attribs;
  return typeof alt === 'string' ? alt : undefined;
};

/**
 * Converts Matrix `formatted_body` (HTML) into a normalized plain-text preview.
 * Returns `undefined` for invalid, oversized, blank, or unparsable input.
 */
export const formattedBodyToPreviewText = (formattedBody: unknown): string | undefined => {
  if (typeof formattedBody !== 'string') return undefined;
  if (formattedBody.length > MAX_FORMATTED_BODY_LENGTH) return undefined;
  if (formattedBody.trim().length === 0) return undefined;

  try {
    const nodes = parse(formattedBody);
    const stack: ChildNode[] = [];
    for (let index = nodes.length - 1; index >= 0; index -= 1) {
      stack.push(nodes[index]);
    }

    let result = '';
    while (stack.length > 0) {
      const node = stack.pop();
      if (node === undefined) break;

      if (isText(node)) {
        result += node.data;
      } else {
        const name = getElementName(node);
        if (name === undefined || !SKIPPED_TAGS.has(name)) {
          if (name === 'img') {
            const alt = getImageAlt(node);
            if (alt !== undefined && alt.trim().length > 0) {
              result += alt;
            }
          } else {
            if (name !== undefined && BLOCK_BOUNDARY_TAGS.has(name)) {
              result += ' ';
            }
            pushChildren(node, stack);
          }
        }
      }
    }

    const normalized = result.replace(/\s+/g, ' ').trim();
    return normalized.length > 0 ? normalized : undefined;
  } catch {
    return undefined;
  }
};
