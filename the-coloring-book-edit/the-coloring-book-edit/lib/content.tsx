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

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const match of text.matchAll(INTERNAL_LINK)) {
    const [full, label, href] = match;
    const start = match.index ?? 0;
    if (start > last) nodes.push(text.slice(last, start));
    nodes.push(<Link key={key++} href={href}>{label}</Link>);
    last = start + full.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export function renderContent(content: string) {
  return content.split(/\n{2,}/).map((block, i) => {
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
  const blocks = content
    .replace(/^(##[^\n]*)\n(### )/gm, '$1\n\n$2')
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
