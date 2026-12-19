import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import ProjectTabs from '../src/components/project/ProjectTabs';

test('shared project navigation exposes only read views', () => {
  const shared = renderToStaticMarkup(<ProjectTabs shared activeTab="overview" />);
  expect(shared).toContain('Overview');
  expect(shared).toContain('Analytics');
  expect(shared).not.toMatch(/Integration|Settings/);
  const owned = renderToStaticMarkup(<ProjectTabs activeTab="integration" />);
  expect(owned).toContain('Integration');
});
