import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';
import { loadDict } from './helpers';

const profile = vi.hoisted(() => ({ id: 'reset-learner', name: 'Learner', createdAt: 1, needsSetup: true }));
vi.mock('../src/state/profiles', () => ({
  useProfiles: (selector: (state: unknown) => unknown) => selector({ profiles: [profile], activeId: profile.id }),
  activateProfile: vi.fn(), selectableProfiles: (p: { needsSetup?: boolean }[]) => p.filter((x) => !x.needsSetup), profileStorageKey: (base: string) => base,
}));
vi.mock('../src/state/dict', () => ({ useDict: () => ({ dict: loadDict() }) }));
vi.mock('../src/lib/backup', () => ({ parseBackup: vi.fn(), saveNewProfile: vi.fn() }));
vi.mock('../src/lib/profileReset', () => ({ completeProfileSetup: vi.fn() }));
import { Setup } from '../src/pages/Setup';

beforeEach(() => { profile.needsSetup = true; });

function renderSetup() {
  return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: ['/me'] }, createElement(Setup)));
}

it('opens the welcome screen with import and level/diagnostic choices after reset, including when revisiting /me', () => {
  const html = renderSetup();
  expect(html).toContain('Welcome to Fùxí');
  expect(html).toContain('Choose level / diagnostic');
  expect(html).toContain('Import your profile');
  expect(html).toContain('Import Fùxí backup');
  expect(html).not.toContain('What does this word mean?');
  expect(html).not.toContain('Back to my profile');
  expect(html).not.toContain('Continue with a profile on this device');
});

it('keeps the usual create/import screen for adding a learner after setup is complete', () => {
  profile.needsSetup = false;
  const html = renderSetup();
  expect(html).toContain('Choose level / diagnostic');
  expect(html).toContain('Import your profile');
  expect(html).not.toContain('What does this word mean?');
});
