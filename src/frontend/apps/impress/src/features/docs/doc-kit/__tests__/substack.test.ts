import { describe, expect, it } from 'vitest';

import { toSubstackHtml } from '../utils/substack';

describe('toSubstackHtml', () => {
  it('strips editor markup and unsafe links', () => {
    const { html } = toSubstackHtml(
      '<div class="bn-block" data-id="1"><p style="color:red" class="x">Hello <span data-style="x"><strong>world</strong></span> <a href="https://a.example" target="_blank">link</a> <a href="javascript:x()">bad</a></p></div><p></p>',
    );
    expect(html).toBe(
      '<p>Hello <strong>world</strong> <a href="https://a.example">link</a> bad</p>',
    );
  });

  it('numbers footnotes in order of use and lists them at the end', () => {
    const exported = toSubstackHtml(
      '<p>First[^b] and second[^a], first again[^b].</p><p>[^a]: Note A</p><p>[^b]: Note <em>B</em></p><p>Lost[^z].</p>',
    );
    expect(exported.html).toBe(
      '<p>First<sup>1</sup> and second<sup>2</sup>, first again<sup>1</sup>.</p><p>Lost[^z].</p><hr><h4>Notes</h4><ol><li>Note <em>B</em></li><li>Note A</li></ol>',
    );
    expect(exported.footnotes).toBe(2);
    expect(exported.warnings).toEqual(['missing-footnote']);
  });

  it('marks the paywall and lists images and tables', () => {
    const exported = toSubstackHtml(
      '<p>Free</p><p> [Paywall] </p><p>Paid</p><img src="/media/a.png" alt="A" width="10"><table><tr><td>1</td></tr></table>',
    );
    expect(exported.hasPaywall).toBe(true);
    expect(exported.html).toContain(
      '<p>Free</p><hr><p><strong>[Paywall: insert the Substack paywall here and delete this line]</strong></p><p>Paid</p>',
    );
    expect(exported.html).toContain('<img src="/media/a.png" alt="A">');
    expect(exported.images).toEqual(['/media/a.png']);
    expect(exported.warnings).toEqual(['table']);
  });
});

describe('toSubstackHtml with what the editor leaves behind', () => {
  it('drops blocks holding only an object replacement character', () => {
    const exported = toSubstackHtml(
      '<p>One</p><p>￼</p><img src="https://example.com/a.png" alt="A"><p>Two</p>',
    );
    expect(exported.html).toBe(
      '<p>One</p><img src="https://example.com/a.png" alt="A"><p>Two</p>',
    );
    expect(exported.images).toEqual(['https://example.com/a.png']);
  });
});
