import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MantineProvider } from '@mantine/core';
import { expectNoViolations } from '~/test-utils/accessibility';

const switcher = vi.hoisted(() => ({ switchPerson: vi.fn() }));
vi.mock('../switchPerson', async importOriginal => ({ ...(await importOriginal<typeof import('../switchPerson')>()), switchPerson: switcher.switchPerson }));

import { DemoBanner } from '../DemoBanner';
import { resetSwitchForTests } from '../switchPerson';

const renderBanner = (onReset = vi.fn()) => {
  const view = render(<MantineProvider env="test"><DemoBanner onReset={onReset} /></MantineProvider>);
  return { ...view, onReset };
};

beforeEach(() => { resetSwitchForTests(); switcher.switchPerson.mockReset(); });

describe('DemoBanner', () => {
  it('says it is a demo, that nothing is saved, and who the visitor is', () => {
    renderBanner();
    expect(screen.getByText(/this is a demo/i)).toBeInTheDocument();
    expect(screen.getByText(/nothing is saved/i)).toBeInTheDocument();
    expect(screen.getByText('You are Mara')).toBeInTheDocument();
  });

  it('switches to the other person', async () => {
    renderBanner();
    await userEvent.click(screen.getByRole('button', { name: 'Switch to Theo' }));
    expect(switcher.switchPerson).toHaveBeenCalledWith('theo');
  });

  it('resets the demo', async () => {
    const { onReset } = renderBanner();
    await userEvent.click(screen.getByRole('button', { name: 'Reset demo' }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('gives each control a height of at least 44px', () => {
    renderBanner();
    for (const button of screen.getAllByRole('button')) expect(button.style.minHeight).toBe('44px');
  });

  it('passes the accessibility checks', async () => {
    const { container } = renderBanner();
    await expectNoViolations(container);
  });

  it('uses none of the banned words', () => {
    renderBanner();
    expect(document.body.textContent).not.toMatch(/overdue|missed|streak|late|failed|error|warning|alert/i);
  });
});
