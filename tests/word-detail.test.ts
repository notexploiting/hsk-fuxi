import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, it, vi } from 'vitest';
import { WordDetail } from '../src/pages/WordDetail';
import { loadDict } from './helpers';

vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => {}, del: async () => {} }));
vi.mock('../src/state/dict', () => ({
  useDict: () => ({ dict: loadDict(), version: 1, cedictReady: true }),
}));

it.each([
  ['/words/%25', '%'],
  ['/words/%E9%9B%BB%E8%85%A6', '电脑'],
])('opens %s using the decoded route parameter', (path, word) => {
  const html = renderToStaticMarkup(
    createElement(MemoryRouter, { initialEntries: [path] },
      createElement(Routes, null, createElement(Route, { path: '/words/:word', element: createElement(WordDetail) })),
    ),
  );
  expect(html).toContain(`>${word}</h1>`);
});
