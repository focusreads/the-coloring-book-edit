export function renderContent(content: string) {
  return content.split(/\n{2,}/).map((block, i) => {
    if (block.startsWith('## ')) return <h2 key={i}>{block.slice(3)}</h2>;
    if (block.startsWith('- ')) return <ul key={i}>{block.split('\n').map((l, j) => <li key={j}>{l.replace(/^- /, '')}</li>)}</ul>;
    return <p key={i}>{block}</p>;
  });
}
