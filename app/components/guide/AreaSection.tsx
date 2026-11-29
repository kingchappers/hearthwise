import { List, Stack, Text, Title } from '@mantine/core';
import type { Area } from '~/lib/guideContent';

export const NEEDS_TWO_NOTE = 'This needs the other person to have joined.';

// One area's panel on the Help page.
export function AreaSection({ area }: { area: Area }) {
  return (
    <Stack gap="sm">
      {area.needsTwo && <Text fw={600}>{NEEDS_TWO_NOTE}</Text>}
      <Text>{area.purpose}</Text>
      <Title order={3} size="h5">How to use it well</Title>
      <List spacing="xs">
        {area.howTo.map(line => <List.Item key={line}>{line}</List.Item>)}
      </List>
      <Title order={3} size="h5">Example</Title>
      <Text>{area.example}</Text>
    </Stack>
  );
}
