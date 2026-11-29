import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { MemoryRouter } from 'react-router';
import { expectNoViolations, expectSoundHeadings } from '~/test-utils/accessibility';
import { WELCOME_LINES } from '~/lib/guideContent';
import { expectGuideAfterCreate, guideAfterCreateExpected } from '~/lib/guideHandoff';

const household = vi.hoisted(() => vi.fn());
vi.mock('~/lib/household', () => ({ useHousehold: household }));
vi.mock('~/components/household/InviteLink', () => ({ InviteLink: () => <p>invite link</p> }));
vi.mock('~/components/layout/DefaultLayout', () => ({ DefaultLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

import Guide, { meta } from '../guide';

const ready = (memberCount: number) => ({ status: 'ready', data: { household: { memberCount } } });

function renderGuide(state?: unknown) {
  return render(
    <MantineProvider>
      <MemoryRouter initialEntries={[{ pathname: '/guide', state }]}>
        <Guide />
      </MemoryRouter>
    </MantineProvider>,
  );
}

beforeEach(() => {
  household.mockReturnValue(ready(1));
});

describe('Welcome guide', () => {
  it('is titled Welcome guide with one h1, which has focus', () => {
    expect(meta({} as never)).toEqual([{ title: 'Welcome guide – Hearthwise' }]);
    renderGuide();
    const h1 = screen.getByRole('heading', { level: 1, name: 'Welcome guide' });
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(h1).toHaveFocus();
  });

  it('has a Skip link to Today before the heading', () => {
    renderGuide();
    const skip = screen.getByRole('link', { name: 'Skip' });
    expect(skip).toHaveAttribute('href', '/');
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(skip.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows the invite step for a creator on their own', () => {
    renderGuide({ due: 'creator' });
    expect(screen.getByRole('heading', { name: 'Add the other person' })).toBeInTheDocument();
    expect(screen.getByText('invite link')).toBeInTheDocument();
  });

  it('has no invite step for someone who joined, a pair, no state or odd state', () => {
    renderGuide({ due: 'joined' });
    expect(screen.queryByText('invite link')).toBeNull();
  });

  it('has no invite step once the other person has joined', () => {
    household.mockReturnValue(ready(2));
    renderGuide({ due: 'creator' });
    expect(screen.queryByText('invite link')).toBeNull();
  });

  it.each([undefined, 'creator', { due: 'x' }])('has no invite step for state %j', state => {
    renderGuide(state);
    expect(screen.queryByText('invite link')).toBeNull();
  });

  it('shows one line for each area, and where to find the guide again', () => {
    renderGuide();
    for (const line of WELCOME_LINES) expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.getByText('You can open this guide again from Help.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'More detail in Help' })).toHaveAttribute('href', '/help');
  });

  it('clears the create flag when it opens', () => {
    expectGuideAfterCreate();
    renderGuide({ due: 'creator' });
    expect(guideAfterCreateExpected()).toBe(false);
  });

  it('passes the accessibility checks', async () => {
    const { container } = renderGuide({ due: 'creator' });
    await expectNoViolations(container);
    expectSoundHeadings(container);
  });
});
