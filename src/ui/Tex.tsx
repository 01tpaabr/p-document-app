import { useMemo } from 'react';
import katex from 'katex';

export function Tex({ src }: { src: string }) {
  const html = useMemo(() => katex.renderToString(src, { throwOnError: false, strict: 'ignore' }), [src]);
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}
