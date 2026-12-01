import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { expectNoViolations } from '~/test-utils/accessibility';
import { DemoNote } from '../DemoNote';

const renderNote = (feature: 'feeds' | 'notifications') => render(<MantineProvider env="test"><DemoNote feature={feature} /></MantineProvider>);

describe('DemoNote', () => {
  it('says calendar links need a real account, and what they do there', () => {
    renderNote('feeds');
    expect(screen.getByRole('note')).toHaveTextContent('Calendar links need a real account.');
    expect(screen.getByRole('note')).toHaveTextContent('Google, Outlook, Apple or Proton');
  });

  it('says notifications need a real account, and that nothing is sent unless asked for', () => {
    renderNote('notifications');
    expect(screen.getByRole('note')).toHaveTextContent('Notifications need a real account.');
    expect(screen.getByRole('note')).toHaveTextContent('nothing is sent unless you turn it on');
  });

  it('passes the accessibility checks and uses none of the banned words', async () => {
    const { container } = renderNote('feeds');
    await expectNoViolations(container);
    expect(document.body.textContent).not.toMatch(/overdue|missed|streak|late|failed|error|warning|alert/i);
  });
});
