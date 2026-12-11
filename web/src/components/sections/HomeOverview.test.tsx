import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import HomeOverview from './HomeOverview';

describe('HomeOverview', () => {
  it('renders the lead headline and three plain text sections with no links or numbers', () => {
    const { container } = render(<HomeOverview />);

    expect(
      screen.getByRole('heading', { level: 2, name: 'Patternflow is an LED synthesizer for playing light.' }),
    ).toBeTruthy();

    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual([
      'Open-source hardware',
      'Media art, made easy to make',
      'Easy and fun',
    ]);

    expect(container.querySelectorAll('a')).toHaveLength(0);
    expect(container.querySelector('svg')).toBeNull();
    expect(container.textContent).not.toContain('01');
  });
});
