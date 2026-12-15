// tests/account-reach-dates-malaysia-day.test.tsx
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getViewer: vi.fn(),
  getTeam: vi.fn(),
  getPendingInvites: vi.fn(),
}));

vi.mock('@/lib/auth/viewer', () => ({ getViewer: mocks.getViewer }));
vi.mock('@/lib/account/data', () => ({ getTeam: mocks.getTeam }));
vi.mock('@/lib/account/invites', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/account/invites')>()),
  getPendingInvites: mocks.getPendingInvites,
}));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }));
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ host: 'openkuasa.com', 'x-forwarded-proto': 'https' }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/app/(app)/reach/actions', () => ({
  createLeadAction: vi.fn(),
  deleteLeadAction: vi.fn(),
  promoteLeadToContactAction: vi.fn(),
  setLeadStageAction: vi.fn(),
  updateLeadAction: vi.fn(),
}));

import { formatDate } from '@/components/account/dates';
import { LeadFunnelTable } from '@/components/reach/lead-funnel-table';
import TeamPage from '@/app/account/team/page';

/** 17:30 UTC on 5 October is 01:30 on 6 October in Kuala Lumpur. */
const AFTER_MIDNIGHT_IN_MALAYSIA = '2026-10-05T17:30:00.000Z';

/** Runs `run` with the process in another time zone, and puts the zone back whatever happens. */
function inZone<T>(zone: string, run: () => T): T {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    return run();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}

beforeEach(() => {
  mocks.getViewer.mockResolvedValue({
    userId: 'u-1',
    orgId: 'o-1',
    name: 'Alice',
    email: 'alice@example.test',
    initials: 'A',
    avatarUrl: null,
    orgName: 'Rimba Ventures',
    role: 'owner',
    isDemo: false,
  });
  mocks.getTeam.mockResolvedValue([
    {
      userId: 'u-2',
      name: 'Bob',
      email: 'bob@example.test',
      initials: 'B',
      avatarUrl: null,
      role: 'member',
      joinedAt: AFTER_MIDNIGHT_IN_MALAYSIA,
      isYou: false,
    },
  ]);
  mocks.getPendingInvites.mockResolvedValue([
    {
      id: 'inv-1',
      email: 'carol@example.test',
      role: 'member',
      token: 'tok',
      expiresAt: '2026-10-31T17:00:00.000Z', // 1 November, 01:00 in Kuala Lumpur
    },
  ]);
});

describe('a saved moment shown in the workspace is dated by the Kuala Lumpur day', () => {
  it('the account card date names the Malaysian day whatever zone the machine is in', () => {
    for (const zone of ['UTC', 'America/New_York', 'Asia/Tokyo']) {
      expect(inZone(zone, () => formatDate(AFTER_MIDNIGHT_IN_MALAYSIA)), zone).toBe('06 Oct 2026');
    }
    expect(formatDate('2026-10-05T02:00:00.000Z')).toBe('05 Oct 2026');
    expect(formatDate('not a date')).toBeNull();
  });

  it('the Reach leads table dates a lead by the Malaysian day it was created', () => {
    const html = inZone('UTC', () =>
      renderToStaticMarkup(
        <LeadFunnelTable
          leads={[
            {
              id: 'lead-1',
              name: 'Aisyah',
              channel: 'whatsapp',
              stage: 'lead',
              source: 'ad',
              created_at: AFTER_MIDNIGHT_IN_MALAYSIA,
              promoted_contact_id: null,
            },
          ]}
          canEdit={false}
        />,
      ),
    );
    expect(html).toContain('6 Oct 2026');
    expect(html).not.toContain('5 Oct 2026');
  });

  it('the Team page shows the Malaysian day a member joined and an invite expires', async () => {
    const html = renderToStaticMarkup(await TeamPage());
    expect(html).toContain('06 Oct 2026');
    expect(html).toContain('01 Nov 2026');
    expect(html).not.toContain('05 Oct 2026');
    expect(html).not.toContain('31 Oct 2026');
  });
});
