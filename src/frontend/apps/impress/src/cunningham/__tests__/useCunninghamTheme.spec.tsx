import { useCunninghamTheme } from '../useCunninghamTheme';

describe('<useCunninghamTheme />', () => {
  it('changing theme update tokens', () => {
    expect(
      useCunninghamTheme.getState().currentTokens.globals?.colors['brand-500'],
    ).toBe('#6969DF');

    // Change theme
    useCunninghamTheme.getState().setTheme('dsfr');

    expect(
      useCunninghamTheme.getState().currentTokens.globals?.colors['brand-500'],
    ).toBe('#4C6CEF');
  });
});
