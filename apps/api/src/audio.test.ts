import { describe, expect, it } from 'vitest';
import { parseRange } from './audio.ts';

describe('rangos del reproductor', () => {
  it.each([
    ['bytes=0-43', { start: 0, end: 43 }],
    ['bytes=95-', { start: 95, end: 99 }],
    ['bytes=-10', { start: 90, end: 99 }],
    ['bytes=95-200', { start: 95, end: 99 }],
    ['bytes=100-', null],
    ['bytes=20-10', null],
    ['bytes=-0', null],
    ['bytes=0-1,4-5', null],
  ])('interpreta %s', (header, expected) => {
    expect(parseRange(header, 100)).toEqual(expected);
  });
});
