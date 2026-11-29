import { useEffect, useRef } from 'react';
import { Anchor, Stack, Text, Title } from '@mantine/core';
import { Link, useLocation } from 'react-router';
import { InviteLink } from '~/components/household/InviteLink';
import { DefaultLayout } from '~/components/layout/DefaultLayout';
import { WELCOME_LINES } from '~/lib/guideContent';
import { clearGuideAfterCreate, guideDue } from '~/lib/guideHandoff';
import { useHousehold } from '~/lib/household';
import { pageTitle } from '~/lib/pageTitle';
import type { Route } from './+types/guide';

export const meta: Route.MetaFunction = () => [{ title: pageTitle('Welcome guide') }];

const LINK_STYLE = { display: 'inline-flex', alignItems: 'center', minHeight: 44 } as const;

function GuideContent() {
  const { state } = useLocation();
  const household = useHousehold();
  const heading = useRef<HTMLHeadingElement>(null);
  const showInvite = guideDue(state) === 'creator' && household.status === 'ready' && household.data.household.memberCount < 2;

  useEffect(() => {
    clearGuideAfterCreate();
    heading.current?.focus();
  }, []);

  return (
    <Stack maw={640}>
      <Anchor component={Link} to="/" style={LINK_STYLE}>Skip</Anchor>
      <Title order={1} size="h3" ref={heading} tabIndex={-1}>Welcome guide</Title>
      {showInvite && (
        <Stack>
          <Title order={2} size="h4">Add the other person</Title>
          <Text>Hearthwise is for the two of you. Send them a link to join.</Text>
          <InviteLink />
        </Stack>
      )}
      <Title order={2} size="h4">What each part is for</Title>
      <Stack gap="sm">
        {WELCOME_LINES.map(line => <Text key={line}>{line}</Text>)}
      </Stack>
      <Text>You can open this guide again from Help.</Text>
      <Anchor component={Link} to="/help" style={LINK_STYLE}>More detail in Help</Anchor>
    </Stack>
  );
}

export default function Guide() {
  return (
    <DefaultLayout>
      <GuideContent />
    </DefaultLayout>
  );
}
