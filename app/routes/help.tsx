import { useEffect, useState } from 'react';
import { Accordion, Anchor, List, Stack, Text, Title } from '@mantine/core';
import { Link, useLocation } from 'react-router';
import { AreaSection } from '~/components/guide/AreaSection';
import { DefaultLayout } from '~/components/layout/DefaultLayout';
import { isDemo } from '~/demo/flag';
import { AREAS, GENERAL, generalFor } from '~/lib/guideContent';
import { pageTitle } from '~/lib/pageTitle';
import type { Route } from './+types/help';

export const meta: Route.MetaFunction = () => [{ title: pageTitle('Help') }];

const KNOWN_IDS = [...AREAS, ...GENERAL].map(item => item.id);

function idFromHash(hash: string): string | undefined {
  const id = decodeURIComponent(hash.replace(/^#/, ''));
  return KNOWN_IDS.includes(id) ? id : undefined;
}

function HelpContent() {
  const { hash } = useLocation();
  const [open, setOpen] = useState<string[]>(() => {
    const id = idFromHash(hash);
    return id ? [id] : [];
  });

  useEffect(() => {
    const id = idFromHash(hash);
    if (!id) return;
    setOpen(current => (current.includes(id) ? current : [...current, id]));
    document.getElementById(id)?.scrollIntoView({ block: 'start' });
  }, [hash]);

  return (
    <Stack maw={640}>
      <Title order={1} size="h3">Help</Title>
      <Text>What each part of the app is for, and how to use it well.</Text>
      <Anchor component={Link} to="/guide" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>Welcome guide</Anchor>
      <Accordion multiple variant="separated" order={2} value={open} onChange={setOpen}>
        {AREAS.map(area => (
          <Accordion.Item key={area.id} value={area.id} id={area.id}>
            <Accordion.Control style={{ minHeight: 44 }}>{area.title}</Accordion.Control>
            <Accordion.Panel><AreaSection area={area} /></Accordion.Panel>
          </Accordion.Item>
        ))}
        {generalFor(isDemo()).map(item => (
          <Accordion.Item key={item.id} value={item.id} id={item.id}>
            <Accordion.Control style={{ minHeight: 44 }}>{item.title}</Accordion.Control>
            <Accordion.Panel>
              <List spacing="xs">
                {item.lines.map(line => <List.Item key={line}>{line}</List.Item>)}
              </List>
            </Accordion.Panel>
          </Accordion.Item>
        ))}
      </Accordion>
    </Stack>
  );
}

export default function Help() {
  return (
    <DefaultLayout>
      <HelpContent />
    </DefaultLayout>
  );
}
