import { describe, expect, it } from 'vitest';

import { readSafeModeParam } from '../stores/useWorkshopStore';

describe('safe mode in the address', () => {
  it.each([
    ['', undefined],
    ['?other=1', undefined],
    ['?safe-mode=1', true],
    ['?safe-mode', true],
    ['?a=b&safe-mode=true', true],
    ['?safe-mode=0', false],
    ['?safe-mode=false', false],
  ])('reads %s', (search, expected) => {
    expect(readSafeModeParam(search)).toBe(expected);
  });
});
