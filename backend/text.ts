// Parser for event text: Markdown with {{ state.access }} and {% if %} / {% elif %} / {% else %} / {% endif %} tags.
// Markdown is rendered by the player, once the tags are resolved against the current state.

import type {ConditionalText, TextPart} from '../types.ts';
import type {ParseContext} from './expressions.ts';
import {parseCondition, parseStateAccess} from './expressions.ts';

const TAG_REGEX = /\{\{\s*(.*?)\s*\}\}|\{%\s*(.*?)\s*%\}/gs;
// A {% tag %} alone on its line takes its line break with it, so it doesn't leave a blank line
const BLOCK_TAG_LINE = /^[ \t]*(\{%.*?%\})[ \t]*(?:\n|$)/gm;

interface OpenIf {
  node: ConditionalText;
  parent: TextPart[];
}

export function parseText(markdown: string, context: ParseContext): TextPart[] {
  const source = markdown.replace(BLOCK_TAG_LINE, '$1');
  const root: TextPart[] = [];
  const stack: OpenIf[] = [];
  let current = root;
  let last = 0;

  for (const match of source.matchAll(TAG_REGEX)) {
    const [tag, path, statement] = match;
    if (match.index > last) {
      current.push(source.slice(last, match.index));
    }
    last = match.index + tag.length;

    try {
      if (path !== undefined) {
        current.push(parseStateAccess(path, context));
        continue;
      }

      const [, keyword, rest] = /^(\w*)\s*(.*)$/s.exec(statement)!;
      const open = stack.at(-1);
      if (keyword === 'if') {
        const node: ConditionalText = {_type: 'if', branches: [{condition: parseCondition(rest, context), parts: []}]};
        current.push(node);
        stack.push({node, parent: current});
        current = node.branches[0].parts;
      } else if (keyword === 'elif') {
        if (!open || open.node.else) {
          throw new Error(open ? "'elif' can't come after 'else'" : "'elif' without 'if'");
        }
        const branch = {condition: parseCondition(rest, context), parts: []};
        open.node.branches.push(branch);
        current = branch.parts;
      } else if (keyword === 'else' || keyword === 'endif') {
        if (rest) {
          throw new Error(`'${keyword}' takes no condition`);
        }
        if (!open) {
          throw new Error(`'${keyword}' without 'if'`);
        }
        if (keyword === 'endif') {
          stack.pop();
          current = open.parent;
        } else if (open.node.else) {
          throw new Error("'if' can only have one 'else'");
        } else {
          open.node.else = [];
          current = open.node.else;
        }
      } else {
        throw new Error('expected if, elif, else or endif');
      }
    } catch (e) {
      throw new Error(`Invalid ${path === undefined ? 'tag' : 'template'} '${tag}': ${(e as Error).message}`, {
        cause: e,
      });
    }
  }

  if (stack.length > 0) {
    throw new Error("Missing '{% endif %}'");
  }
  if (last < source.length) {
    current.push(source.slice(last));
  }
  return root;
}
