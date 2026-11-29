export function EvidenceText({ note }: { note: string }) {
  return <p className="evidence-note">{note.split(/(https:\/\/[^\s<>]+)/g).map((part, index) => {
    if (index % 2) {
      try {
        const url = new URL(part);
        if (url.protocol === 'https:' && !url.username && !url.password) {
          return <a key={index} href={url.href} target="_blank" rel="noreferrer">{part}</a>;
        }
      } catch { /* Preserve invalid links as plain evidence text. */ }
    }
    return part;
  })}</p>;
}
