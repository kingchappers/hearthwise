import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FeedView, ImportedView } from '../../../../src/calendar/types';
import { zonedInstant } from '../../../../src/shared/zoned';
import type { TimelineInputs } from '../../../../src/shared/timeline';
import type { Task } from '../../../../src/tasks/types';
import { expectNoViolations } from '~/test-utils/accessibility';
import { WeekendsView } from '../WeekendsView';
import { MEMBERS, SAM, TODAY, busy, event, renderIn } from './fixtures';

// TODAY is Monday 2026-11-16, so the weekends are 21 and 22, 28 and 29 November, 5 and 6 December, and 12 and 13 December.
const task = (over: Partial<Task> = {}): Task => ({
  id: 't1', title: 'Bins', fieldTimes: {}, assignee: SAM, repeat: { type: 'none' }, cycleSeq: 1, ruleVersion: 1, checklist: [], checklistState: {}, status: 'open', createdBy: SAM,
  updatedAt: 1, dueOn: '2026-11-22', ...over,
});
const FEEDS: FeedView[] = [{ id: 'f1', label: 'Work', owner: 'Sam', mine: true, share: 'busy', status: 'ok', fetchedAt: Date.parse('2026-11-16T09:00:00Z') }];
const standup: ImportedView = { feedId: 'f1', owner: 'Sam', title: 'Standup', allDay: false, startMs: zonedInstant('2026-11-28', '09:30', 'Europe/London'), endMs: zonedInstant('2026-11-28', '10:00', 'Europe/London') };

const base = (over: Partial<TimelineInputs> = {}) => (): TimelineInputs => ({ events: [], tasks: [], members: MEMBERS, timezone: 'Europe/London', ...over });
const noSmallButtons = () => {
  for (const control of [...screen.queryAllByRole('button'), ...screen.queryAllByRole('link')]) expect(control, control.textContent ?? '').toHaveStyle({ minHeight: '44px' });
};
const render = (props: Partial<React.ComponentProps<typeof WeekendsView>> = {}) => renderIn(
  <WeekendsView today={TODAY} inputsFor={base()} viewer={SAM} unsavedIds={new Set()} complete onOpen={vi.fn()} {...props} />,
);
const dayOf = (name: string): HTMLElement => screen.getByRole('heading', { level: 3, name }).closest('section') as HTMLElement;

describe('WeekendsView', () => {
  it('lists four weekends in order, one heading each, with Saturday before Sunday', () => {
    render();
    expect(screen.getAllByRole('heading', { level: 2 }).map(heading => heading.textContent)).toEqual([
      '21 and 22 November', '28 and 29 November', '5 and 6 December', '12 and 13 December',
    ]);
    const days = screen.getAllByRole('heading', { level: 3 }).map(heading => heading.textContent);
    expect(days.slice(0, 4)).toEqual(['Sat 21 Nov', 'Sun 22 Nov', 'Sat 28 Nov', 'Sun 29 Nov']);
    expect(days).toHaveLength(8);
  });

  it('names each weekend section by its heading', () => {
    render();
    expect(screen.getByRole('region', { name: '5 and 6 December' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Sat 28 Nov' })).toBeInTheDocument();
  });

  it('heads this weekend This weekend on a Saturday and on a Sunday, and keeps the Saturday that has gone, in the same words as any day', () => {
    render({ today: '2026-11-29' });
    expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent('This weekend');
    const saturday = dayOf('Sat 28 Nov');
    expect(saturday).toHaveTextContent('Nothing on');
    expect(saturday).not.toHaveTextContent(/past|missed|overdue|gone/i);
  });

  it('shows what is on each day: an event, an imported item, a task due, the dinner and a planned project', () => {
    render({
      inputsFor: (day: string): TimelineInputs => ({
        ...base({
          events: [event({ title: 'Dentist', startOn: '2026-11-21' })], tasks: [task()], imported: [standup], feeds: FEEDS,
          projects: [{ id: 'p1', title: 'Take down the decking', status: 'active', plannedOn: '2026-11-29' }],
        })(),
        ...(day === '2026-12-05' ? { dinner: { title: 'Chilli' } } : {}),
      }),
    });
    expect(within(dayOf('Sat 21 Nov')).getByText('Dentist')).toBeInTheDocument();
    expect(within(dayOf('Sun 22 Nov')).getByText(/Due: Bins/)).toBeInTheDocument();
    expect(within(dayOf('Sat 28 Nov')).getByText('Standup')).toBeInTheDocument();
    expect(within(dayOf('Sun 29 Nov')).getByText(/Take down the decking/)).toBeInTheDocument();
    expect(within(dayOf('Sat 5 Dec')).getByText(/Dinner: Chilli/)).toBeInTheDocument();
  });

  it('says Nothing on for a day with nothing in it, and is not an error', () => {
    render();
    expect(within(dayOf('Sat 12 Dec')).getByText('Nothing on')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('says some items may be missing, once, when a read has not finished, and still shows the days', () => {
    render({ complete: false, inputsFor: base({ events: [event({ title: 'Dentist', startOn: '2026-11-21' })]}) });
    expect(screen.getByRole('status')).toHaveTextContent('Some items may not be showing yet');
    expect(screen.getAllByText('Some items may not be showing yet')).toHaveLength(1);
    expect(within(dayOf('Sat 21 Nov')).getByText('Dentist')).toBeInTheDocument();
  });

  it('opens an event with the page\'s handler, and never a busy item', async () => {
    const onOpen = vi.fn();
    render({ onOpen, inputsFor: base({ events: [event({ id: 'e1', title: 'Dentist', startOn: '2026-11-21' }), busy({ startOn: '2026-11-22' })] }) });
    await userEvent.click(within(dayOf('Sat 21 Nov')).getByRole('button', { name: /Dentist/ }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen.mock.calls[0][0]).toMatchObject({ eventId: 'e1' });
    expect(within(dayOf('Sun 22 Nov')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows another person\'s private event as Busy only: its title is nowhere in the page text or any attribute', () => {
    const { container } = render({ inputsFor: base({ events: [busy({ owner: 'Alex', startOn: '2026-11-21' })] }) });
    expect(within(dayOf('Sat 21 Nov')).getByText('Busy')).toBeInTheDocument();
    expect(within(dayOf('Sat 21 Nov')).getByText(/Alex/)).toBeInTheDocument();
    expect(container.textContent).not.toContain('Secret dentist');
    const attributes = [...container.querySelectorAll('*')].flatMap(element => [...element.attributes].map(attribute => attribute.value));
    expect(attributes.join(' ')).not.toContain('Secret dentist');
  });

  it('has no accessibility violations, and no small controls', async () => {
    const { container } = render({ inputsFor: base({ events: [event({ title: 'Dentist', startOn: '2026-11-21' })], tasks: [task()] }) });
    await expectNoViolations(container);
    noSmallButtons();
  });
});
