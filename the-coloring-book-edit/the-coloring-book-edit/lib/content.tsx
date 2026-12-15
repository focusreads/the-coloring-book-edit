import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * Article content renderer.
 *
 * Content is plain text: blank lines separate blocks, "## " starts a
 * heading, "- " lines form a list. The only inline markup supported is a
 * markdown-style internal link, [anchor text](/some-page), so articles can
 * link to our own pages (T-Shirts, Blog, categories, other articles).
 * External URLs and raw HTML are never rendered as links/markup — anything
 * that is not a simple site-internal path stays plain text, so there is no
 * HTML-injection risk from admin-entered content.
 */
const INTERNAL_LINK = /\[([^\]\n]+)\]\((\/[a-z0-9\-_/]*[a-z0-9\-_])\)/gi;
const BOLD = /\*\*([^*\n]+)\*\*/g;

/** Render **bold** spans as <strong> (older articles use them for FAQ
 *  questions; without this the asterisks showed literally — QA 2026-12-14). */
function renderBold(text: string, keyBase: number): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let key = keyBase;
  for (const match of text.matchAll(BOLD)) {
    const start = match.index ?? 0;
    if (start > last) nodes.push(text.slice(last, start));
    nodes.push(<strong key={key++}>{match[1]}</strong>);
    last = start + match[0].length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const match of text.matchAll(INTERNAL_LINK)) {
    const [full, label, href] = match;
    const start = match.index ?? 0;
    if (start > last) nodes.push(...renderBold(text.slice(last, start), key * 100));
    nodes.push(<Link key={key++} href={href}>{renderBold(label, key * 100)}</Link>);
    last = start + full.length;
  }
  if (last < text.length) nodes.push(...renderBold(text.slice(last), key * 100));
  return nodes;
}

/**
 * Normalize admin-entered content before block splitting:
 * - A heading line (## / ###) always starts its own block, even when the
 *   author wrote it directly under the previous paragraph with no blank
 *   line (QA 2026-12-14: FAQ questions 2+ rendered as literal "###").
 * - A trailing standalone affiliate-disclosure sentence is dropped: the
 *   article template and footer already render the disclosure, so keeping
 *   the in-content copy showed it three times per page.
 */
function normalizeContent(content: string): string {
  const DISCLOSURE_LINE = 'As an Amazon Associate I earn from qualifying purchases.';
  let text = content.replace(/\r\n/g, '\n');
  text = text.replace(/([^\n])\n(#{2,3} )/g, '$1\n\n$2');
  // Drop disclosure copy from the content itself (2026-12-15 audit: some
  // articles end with a disclosure paragraph that has a second generic
  // sentence after the disclosure line, so the old endsWith check missed
  // it and the page showed the disclosure twice in the body plus the
  // footer). The article template renders the disclosure box, so any
  // content block that is, or starts with, the disclosure sentence goes.
  const blocks = text.split(/\n{2,}/).map((block) => {
    const trimmed = block.trim();
    if (trimmed === DISCLOSURE_LINE) return '';
    if (trimmed.startsWith(DISCLOSURE_LINE)) return '';
    if (trimmed.endsWith(DISCLOSURE_LINE)) {
      return trimmed.slice(0, trimmed.length - DISCLOSURE_LINE.length).trimEnd();
    }
    return block;
  }).filter((block) => block.trim().length > 0);
  return blocks.join('\n\n');
}

export function renderContent(content: string) {
  return normalizeContent(content).split(/\n{2,}/).map((block, i) => {
    if (block.startsWith('### ')) {
      const [head, ...rest] = block.split('\n');
      return (<div key={i}><h3>{renderInline(head.slice(4))}</h3>
        {rest.join(' ').trim() && <p>{renderInline(rest.join(' ').trim())}</p>}</div>);
    }
    if (block.startsWith('## ')) {
      const [head, ...rest] = block.split('\n');
      const tail = rest.join('\n').trim();
      return (<div key={i}><h2>{renderInline(head.slice(3))}</h2>
        {tail && renderContent(tail)}</div>);
    }
    if (block.startsWith('- ')) {
      return (
        <ul key={i}>
          {block.split('\n').map((l, j) => <li key={j}>{renderInline(l.replace(/^- /, ''))}</li>)}
        </ul>
      );
    }
    return <p key={i}>{renderInline(block)}</p>;
  });
}

/**
 * Extract the visible FAQ section ("## Frequently asked questions" followed
 * by "### Question?" blocks) so FAQPage JSON-LD can mirror exactly what
 * readers see. Returns [] when the article has no FAQ section.
 */
export function parseFaq(content: string): { question: string; answer: string }[] {
  const blocks = normalizeContent(content)
    .split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const start = blocks.findIndex((b) => /^##\s+frequently asked questions/i.test(b));
  if (start < 0) return [];
  const faqs: { question: string; answer: string }[] = [];
  for (let i = start + 1; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.startsWith('## ')) break;
    if (b.startsWith('### ')) {
      const [head, ...rest] = b.split('\n');
      const inline = rest.join(' ').trim();
      const answer = inline || (blocks[i + 1] && !blocks[i + 1].startsWith('#')
        ? blocks[i + 1].replace(/\s+/g, ' ') : '');
      if (answer) faqs.push({ question: head.slice(4).trim(), answer: answer.replace(/\s+/g, ' ') });
    }
  }
  return faqs;
}
