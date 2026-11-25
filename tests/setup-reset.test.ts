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
  expect(html).toContain('Learner profiles');
  expect(html).toContain('>Set up profile</button>');
  expect(html).toContain('>Import backup</button>');
  expect(html).toContain('Import Fùxí backup');
  expect(html).not.toContain('What does this word mean?');
  expect(html).not.toContain('Back to my profile');
  expect(html).not.toContain('Open a profile');
});

it('keeps the usual create/import screen for adding a learner after setup is complete', () => {
  profile.needsSetup = false;
  const html = renderSetup();
  expect(html).toContain('>Create profile</button>');
  expect(html).toContain('>Import backup</button>');
  expect(html).toContain('aria-label="Open Learner"');
  expect(html).not.toContain('What does this word mean?');
});
