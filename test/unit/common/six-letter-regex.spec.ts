import { SIX_LETTER_WORD } from '../../../src/common/constants';

function applyTrademark(input: string): string {
  SIX_LETTER_WORD.lastIndex = 0;
  return input.replace(SIX_LETTER_WORD, '$&™');
}

describe('SIX_LETTER_WORD regex', () => {
  beforeEach(() => {
    SIX_LETTER_WORD.lastIndex = 0;
  });

  it('should match a standalone 6-letter word', () => {
    expect(applyTrademark('bridge')).toBe('bridge™');
  });

  it('should not match a word shorter than 6 letters', () => {
    expect(applyTrademark('hi')).toBe('hi');
    expect(applyTrademark('Hello')).toBe('Hello');
  });

  it('should not match a 7-letter word', () => {
    expect(applyTrademark('bridges')).toBe('bridges');
  });

  it('should match mixed-case 6-letter words', () => {
    expect(applyTrademark('ABCdef')).toBe('ABCdef™');
  });

  it('should not match 3 letters before a digit', () => {
    expect(applyTrademark('abc123')).toBe('abc123');
  });

  it('should not match 3 letters after a digit', () => {
    expect(applyTrademark('123abc')).toBe('123abc');
  });

  it('should match 6-letter portion of hyphenated words', () => {
    expect(applyTrademark('well-formed')).toBe('well-formed™');
  });

  it('should match multiple 6-letter words in a sentence', () => {
    expect(applyTrademark('The bridge across')).toBe('The bridge™ across™');
  });

  it('should match when adjacent to punctuation', () => {
    expect(applyTrademark('bridge.')).toBe('bridge™.');
  });

  it('should match inside quotes', () => {
    expect(applyTrademark('"bridge"')).toBe('"bridge™"');
  });

  it('should return empty string unchanged', () => {
    expect(applyTrademark('')).toBe('');
  });

  it('should not match unicode non-ASCII letters', () => {
    expect(applyTrademark('café12')).toBe('café12');
  });

  it('should not match a word embedded in a longer word', () => {
    expect(applyTrademark('abcdefgh')).toBe('abcdefgh');
  });

  it('should match multiple words separated by spaces', () => {
    expect(applyTrademark('simple things matter')).toBe(
      'simple™ things™ matter™',
    );
  });

  it('should not match words with digits in the middle', () => {
    expect(applyTrademark('ab3def')).toBe('ab3def');
  });

  it('should match 6-letter word at start of string', () => {
    expect(applyTrademark('abcdef xyz')).toBe('abcdef™ xyz');
  });

  it('should match 6-letter word at end of string', () => {
    expect(applyTrademark('xyz abcdef')).toBe('xyz abcdef™');
  });
});
