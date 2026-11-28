// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { Glyph } from '@/components/glyph/Glyph';

describe('<Glyph> component', () => {
  it('renders the original SVG markup for a valid name', () => {
    const { container, getByRole } = render(<Glyph name="agents/research" label="Research agent" />);
    const svg = getByRole('img');
    expect(svg).toBeTruthy();
    expect(svg.getAttribute('viewBox')).toBe('0 0 32 32');
    // Inner content comes from the generated registry (paths drawn with currentColor).
    expect(container.querySelector('svg')?.innerHTML).toContain('<circle');
    expect(svg.getAttribute('stroke')).toBe('currentColor');
  });

  it('is decorative (aria-hidden) without a label', () => {
    const { getByRole } = render(<Glyph name="states/success" />);
    expect(getByRole('img', { hidden: true }).getAttribute('aria-hidden')).toBe('true');
  });

  it('degrades to a labeled placeholder instead of crashing on unknown glyphs', () => {
    const { getByTitle } = render(<Glyph name="agents/does-not-exist" />);
    expect(getByTitle('missing glyph: agents/does-not-exist')).toBeTruthy();
  });

  it('scales with the size prop', () => {
    const { getByRole } = render(<Glyph name="navigation/guard" size={28} label="Guard" />);
    const svg = getByRole('img');
    expect(svg.getAttribute('width')).toBe('28');
    expect(svg.getAttribute('height')).toBe('28');
  });
});
