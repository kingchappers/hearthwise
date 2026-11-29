import { Anchor } from '@mantine/core';
import { Link } from 'react-router';
import { helpLink } from '~/lib/guideContent';

// The link an empty screen shows to its section of the Help page.
export function HowThisWorks({ area }: { area: string }) {
  return (
    <Anchor component={Link} to={helpLink(area)} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>
      How this works
    </Anchor>
  );
}
