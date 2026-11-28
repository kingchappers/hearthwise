import { Stack, Text, Title } from '@mantine/core';
import { nextWeekends } from '../../../src/shared/schedule';
import { buildTimeline } from '../../../src/shared/timeline';
import type { TimelineInputs, TimelineItem } from '../../../src/shared/timeline';
import { dayHeading, SOME_MISSING, weekendHeading } from '~/lib/calendarText';
import { TimelineList } from './TimelineList';

export interface WeekendsViewProps {
  today: string;
  inputsFor: (day: string) => TimelineInputs;
  viewer: string;
  unsavedIds: ReadonlySet<string>;
  // False while a read behind the days has not finished, so a day with nothing on may not be empty.
  complete: boolean;
  now?: number;
  onOpen: (item: TimelineItem) => void;
}

const WEEKENDS = 4;

// The next four weekends, each as its Saturday over its Sunday. One column at every width, like the week view, so it reads at 360px and at
// the largest text size.
export function WeekendsView({ today, inputsFor, viewer, unsavedIds, complete, now, onOpen }: WeekendsViewProps) {
  return (
    <Stack gap="lg">
      {!complete && <Text role="status" size="sm">{SOME_MISSING}</Text>}
      {nextWeekends(today, WEEKENDS).map(({ saturday, sunday }) => {
        const heading = weekendHeading(saturday, sunday, today);
        return (
          <section key={saturday} aria-labelledby={`weekend-${saturday}`}>
            <Title order={2} size="h4" id={`weekend-${saturday}`}>{heading}</Title>
            <Stack gap="md" mt="xs">
              {[saturday, sunday].map(day => {
                const inputs = inputsFor(day);
                return (
                  <section key={day} aria-labelledby={`weekend-day-${day}`}>
                    <Title order={3} size="h5" id={`weekend-day-${day}`}>{dayHeading(day, today)}</Title>
                    <TimelineList timeline={buildTimeline(day, inputs, viewer)} unsavedIds={unsavedIds} feeds={inputs.feeds} members={inputs.members} now={now} onOpen={onOpen} />
                  </section>
                );
              })}
            </Stack>
          </section>
        );
      })}
    </Stack>
  );
}
