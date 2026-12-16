import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import { docxToHtml } from '../utils/docx';

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';

const paragraph = (text: string, props = '', extra = '') =>
  `<w:p><w:pPr>${props}</w:pPr><w:r><w:t>${text}</w:t></w:r>${extra}</w:p>`;

const listProps = (level: number) =>
  `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="1"/></w:numPr>`;

const buildDocx = async (body: string) => {
  const zip = new JSZip();
  zip.file(
    'word/document.xml',
    `<?xml version="1.0"?><w:document ${NS}><w:body>${body}</w:body></w:document>`,
  );
  zip.file(
    'word/styles.xml',
    `<?xml version="1.0"?><w:styles ${NS}><w:style w:styleId="Titre2"><w:name w:val="heading 2"/></w:style></w:styles>`,
  );
  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/></Relationships>`,
  );
  zip.file('word/media/image1.png', new Uint8Array([1, 2, 3]));
  return new Blob([await zip.generateAsync({ type: 'arraybuffer' })]);
};

describe('docxToHtml', () => {
  it('reads headings by style name, nested lists, tables and images', async () => {
    const html = await docxToHtml(
      await buildDocx(
        [
          paragraph('Growth', '<w:pStyle w:val="Titre2"/>'),
          paragraph('Parent point', listProps(0)),
          paragraph('Child &lt;stat&gt; 40%', listProps(1)),
          paragraph('Second point', listProps(0)),
          paragraph('Plain text'),
          `<w:p><w:r><w:drawing><a:blip r:embed="rId5"/></w:drawing></w:r></w:p>`,
          `<w:tbl><w:tr><w:tc>${paragraph('A')}</w:tc><w:tc>${paragraph('B')}</w:tc></w:tr></w:tbl>`,
        ].join(''),
      ),
    );

    expect(html).toBe(
      '<h2>Growth</h2>' +
        '<ul><li>Parent point<ul><li>Child &lt;stat&gt; 40%</li></ul></li><li>Second point</li></ul>' +
        '<p>Plain text</p>' +
        '<img src="data:image/png;base64,AQID">' +
        '<table><tr><td>A</td><td>B</td></tr></table>',
    );
  });

  it('keeps bold and italic', async () => {
    const html = await docxToHtml(
      await buildDocx(
        '<w:p><w:r><w:rPr><w:b/><w:i/></w:rPr><w:t>Key</w:t></w:r><w:r><w:t> point</w:t></w:r></w:p>',
      ),
    );
    expect(html).toBe('<p><em><strong>Key</strong></em> point</p>');
  });

  it('refuses a file that is not a Word document', async () => {
    const zip = new JSZip();
    zip.file('hello.txt', 'hi');
    await expect(
      docxToHtml(new Blob([await zip.generateAsync({ type: 'arraybuffer' })])),
    ).rejects.toThrow('not a Word document');
  });
});
