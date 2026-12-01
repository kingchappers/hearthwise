import { Paper, Text } from '@mantine/core';

export type DemoFeature = 'feeds' | 'notifications';

const TEXT: Record<DemoFeature, string[]> = {
  feeds: [
    'Calendar links need a real account.',
    'In the full app you add a link from Google, Outlook, Apple or Proton, and its events show here next to your own.',
  ],
  notifications: [
    'Notifications need a real account.',
    'In the full app nothing is sent unless you turn it on, and you choose what you are told and when.',
  ],
};

// Shown where a feature that needs a real account would be. It says what the feature does in the full app, and acts on nothing.
export function DemoNote({ feature }: { feature: DemoFeature }) {
  const [first, rest] = TEXT[feature];
  return (
    <Paper withBorder p="sm" role="note">
      <Text fw={600}>{first}</Text>
      <Text size="sm">{rest}</Text>
    </Paper>
  );
}
