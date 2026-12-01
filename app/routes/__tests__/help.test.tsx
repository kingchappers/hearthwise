import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MantineProvider } from '@mantine/core';
import { MemoryRouter, useNavigate } from 'react-router';
import { expectNoViolations, expectSoundHeadings } from '~/test-utils/accessibility';
import { AREAS, GENERAL } from '~/lib/guideContent';

vi.mock('~/components/layout/DefaultLayout', () => ({ DefaultLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

import Help, { meta } from '../help';

function renderHelp(entry = '/help') {
  return render(
    <MantineProvider>
      <MemoryRouter initialEntries={[entry]}>
        <Help />
      </MemoryRouter>
    </MantineProvider>,
  );
}

function Jump({ to }: { to: string }) {
  const navigate = useNavigate();
  return <button type="button" onClick={() => navigate(to)}>jump</button>;
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

describe('Help', () => {
  it('is titled Help with one h1', () => {
    expect(meta({} as never)).toEqual([{ title: 'Help – Hearthwise' }]);
    renderHelp();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Help' })).toBeInTheDocument();
  });

  it('links to the welcome guide', () => {
    renderHelp();
    expect(screen.getByRole('link', { name: 'Welcome guide' })).toHaveAttribute('href', '/guide');
  });

  it('has a closed section for every area and general tip, each with an element of its own id', () => {
    const { container } = renderHelp();
    for (const item of [...AREAS, ...GENERAL]) {
      expect(screen.getByRole('heading', { level: 2, name: item.title })).toBeInTheDocument();
      expect(container.querySelectorAll(`[id="${item.id}"]`)).toHaveLength(1);
      expect(screen.getByRole('button', { name: item.title })).toHaveAttribute('aria-expanded', 'false');
    }
  });

  it('opens the section the hash names', () => {
    renderHelp('/help#money');
    expect(screen.getByRole('button', { name: 'Money' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Shopping' })).toHaveAttribute('aria-expanded', 'false');
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it('ignores a hash it does not know', () => {
    renderHelp('/help#nowhere');
    for (const item of [...AREAS, ...GENERAL]) {
      expect(screen.getByRole('button', { name: item.title })).toHaveAttribute('aria-expanded', 'false');
    }
  });

  it('opens another section when the hash changes while on the page', async () => {
    render(
      <MantineProvider>
        <MemoryRouter initialEntries={['/help']}>
          <Jump to="/help#recipes" />
          <Help />
        </MemoryRouter>
      </MantineProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'jump' }));
    expect(screen.getByRole('button', { name: 'Recipes' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('puts the two-people note first in the Money section', async () => {
    renderHelp('/help#money');
    const panel = document.getElementById('money') as HTMLElement;
    expect(panel.textContent).toContain('This needs the other person to have joined.');
    expect(panel.textContent!.indexOf('This needs the other person')).toBeLessThan(panel.textContent!.indexOf(AREAS.find(a => a.id === 'money')!.purpose));
  });

  it('shows how to use an area well, and an example', () => {
    renderHelp('/help#shopping');
    expect(screen.getByRole('heading', { level: 3, name: 'How to use it well' })).toBeInTheDocument();
    expect(screen.getByText(AREAS.find(a => a.id === 'shopping')!.example)).toBeInTheDocument();
  });

  it('makes no request', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    renderHelp('/help#money');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('passes the accessibility checks with a section open', async () => {
    const { container } = renderHelp('/help#projects');
    await expectNoViolations(container);
    expectSoundHeadings(container);
  });
});

describe('Help in the demo', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('says what the demo cannot do where the app would describe installing and notifications', () => {
    vi.stubEnv('VITE_DEMO', 'true');
    renderHelp('/help#install');
    expect(screen.getByText(/cannot be installed/)).toBeInTheDocument();
    expect(screen.queryByText(/Add to Home Screen/)).toBeNull();
  });
});
