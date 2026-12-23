import { Tex } from './Tex';

const TEX_MARK = /(?<!\\)\$/;

function cuts(tex: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let k = 0; k < tex.length; k++) {
    const ch = tex[k];
    if (ch === '\\') {
      k++;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (ch === ',' && depth === 0 && (tex.startsWith('\\,', k + 1) || tex.startsWith('\\ ', k + 1))) {
      out.push(tex.slice(from, k + 1));
      from = k + 3;
    }
  }
  out.push(tex.slice(from));
  return out;
}

export function Rich({ text, wrap = false }: { text: string; wrap?: boolean }) {
  const parts = text.split(TEX_MARK);
  const nodes: React.ReactNode[] = [];
  for (let i = 0; i < parts.length; i++) {
    if (i % 2 === 0) {
      const rest = i > 0 ? parts[i].replace(/^[.,:;)]+/, '') : parts[i];
      if (rest) nodes.push(rest);
      continue;
    }
    const after = /^[.,:;)]+/.exec(parts[i + 1] ?? '')?.[0] ?? '';
    const pieces = wrap ? cuts(parts[i]) : [parts[i]];
    pieces.forEach((piece, k) => {
      const last = k === pieces.length - 1;
      if (k > 0) nodes.push(' ');
      nodes.push(
        <span key={`${i}.${k}`} className="tex-piece">
          <Tex src={piece} />
          {last && after}
        </span>,
      );
    });
  }
  return <>{nodes}</>;
}
