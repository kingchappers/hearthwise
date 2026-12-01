import { Button, Group, Text } from '@mantine/core';
import { PEOPLE } from '../../src/demo/people';
import { switchPerson, useCurrentPerson, useSwitching } from './switchPerson';

const reload = (): void => window.location.reload();

// Shown above every page of the demo: what this is, who the visitor is, the person switch, and a reset. The switch and the reset are
// the only controls here, and each is at least 44px high.
export function DemoBanner({ onReset = reload }: { onReset?: () => void }) {
  const person = useCurrentPerson();
  const switching = useSwitching();
  const other = person === 'mara' ? 'theo' : 'mara';
  return (
    <Group data-testid="demo-banner" gap="sm" mb="sm" p="xs" justify="space-between" style={{ border: '1px solid var(--mantine-color-default-border)', borderRadius: 'var(--mantine-radius-md)' }}>
      <div>
        <Text size="sm" fw={600}>This is a demo. Nothing is saved.</Text>
        <Text size="sm">You are {PEOPLE[person].displayName}</Text>
      </div>
      <Group gap="xs">
        <Button variant="default" style={{ minHeight: 44 }} disabled={switching} onClick={() => void switchPerson(other)}>Switch to {PEOPLE[other].displayName}</Button>
        <Button variant="default" style={{ minHeight: 44 }} onClick={onReset}>Reset demo</Button>
      </Group>
    </Group>
  );
}
