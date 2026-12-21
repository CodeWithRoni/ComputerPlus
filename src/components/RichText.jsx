// Plain text written in the admin panel, shown with simple formatting:
// a blank line starts a paragraph, "## " a heading, "### " a smaller heading, "- " a bullet and "1. " a numbered item.
// Web addresses starting with https:// become links. Nothing is inserted as HTML.

function Inline({ text }) {
  const parts = text.split(/(https:\/\/[^\s<>"]+[^\s<>".,;:!?)])/g);
  return parts.map((part, index) => index % 2
    ? <a key={index} href={part} target="_blank" rel="noopener noreferrer">{part.replace(/^https:\/\//, '')}</a>
    : part);
}

export function blocks(source) {
  const result = [];
  for (const line of String(source || '').replace(/\r\n/g, '\n').split('\n')) {
    const text = line.trim();
    const last = result[result.length - 1];
    const heading = /^(#{2,3})\s+(.+)$/.exec(text);
    const bullet = /^[-*•]\s+(.+)$/.exec(text);
    const numbered = /^\d+[.)]\s+(.+)$/.exec(text);
    if (!text) result.push({ type: 'break' });
    else if (heading) result.push({ type: heading[1].length === 2 ? 'h2' : 'h3', text: heading[2] });
    else if (bullet || numbered) {
      const type = bullet ? 'ul' : 'ol';
      const item = (bullet || numbered)[1];
      if (last?.type === type) last.items.push(item);
      else result.push({ type, items: [item] });
    } else if (last?.type === 'p') last.lines.push(text);
    else result.push({ type: 'p', lines: [text] });
  }
  return result.filter(({ type }) => type !== 'break');
}

export default function RichText({ text, className = 'rich-text' }) {
  return <div className={className}>{blocks(text).map((block, index) => {
    if (block.type === 'h2') return <h2 key={index}><Inline text={block.text} /></h2>;
    if (block.type === 'h3') return <h3 key={index}><Inline text={block.text} /></h3>;
    if (block.type === 'ul' || block.type === 'ol') {
      const List = block.type;
      return <List key={index}>{block.items.map((item, i) => <li key={i}><Inline text={item} /></li>)}</List>;
    }
    return <p key={index}>{block.lines.map((line, i) => <span key={i}>{i > 0 && <br />}<Inline text={line} /></span>)}</p>;
  })}</div>;
}
