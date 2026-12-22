/**
 * LaTeX to a standalone SVG, with MathJax (Apache-2.0) as its documentation
 * describes for use outside of a page.
 */
import { liteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor.js';
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js';
import { AllPackages } from 'mathjax-full/js/input/tex/AllPackages.js';
import { TeX } from 'mathjax-full/js/input/tex.js';
import { mathjax } from 'mathjax-full/js/mathjax.js';
import { SVG } from 'mathjax-full/js/output/svg.js';

/** Pixels of one `ex`, the unit MathJax sizes its SVG in, at 16px text. */
const EX_PX = 8;

let convert: ((latex: string) => string) | undefined;

const getConverter = () => {
  if (!convert) {
    const adaptor = liteAdaptor();
    RegisterHTMLHandler(adaptor);
    const html = mathjax.document('', {
      InputJax: new TeX({ packages: AllPackages }),
      OutputJax: new SVG({ fontCache: 'none' }),
    });
    convert = (latex) =>
      adaptor.innerHTML(html.convert(latex, { display: true }) as never);
  }
  return convert;
};

/**
 * The formula as SVG markup sized in pixels, or `undefined` when MathJax
 * reports an error in the LaTeX.
 */
export const latexToSvg = (
  latex: string,
): { svg: string; width: number; height: number } | undefined => {
  let svg: string;
  try {
    svg = getConverter()(latex);
  } catch {
    return undefined;
  }
  if (!svg.startsWith('<svg') || svg.includes('data-mjx-error')) {
    return undefined;
  }

  const widthEx = Number(/ width="([\d.]+)ex"/.exec(svg)?.[1]);
  const heightEx = Number(/ height="([\d.]+)ex"/.exec(svg)?.[1]);
  if (!widthEx || !heightEx) {
    return undefined;
  }
  const width = Math.ceil(widthEx * EX_PX);
  const height = Math.ceil(heightEx * EX_PX);

  return {
    svg: svg
      .replace(/ width="[\d.]+ex"/, ` width="${width}"`)
      .replace(/ height="[\d.]+ex"/, ` height="${height}"`)
      .replace(/currentColor/g, '#000000'),
    width,
    height,
  };
};
