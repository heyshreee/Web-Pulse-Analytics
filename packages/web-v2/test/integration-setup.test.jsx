import { expect, test } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../src/context/ToastProvider';
import IntegrationTab from '../src/components/project/tabs/IntegrationTab';

test('shows website, install and check in order with optional controls collapsed', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter>
      <ToastProvider>
        <IntegrationTab project={{ name: 'Local' }} allowedOrigins={[]} snippetType="cdn"
          activeSnippet="example" snippetLanguage="markup" setSnippetType={() => {}} />
      </ToastProvider>
    </MemoryRouter>
  );
  expect(html).toMatch(/1\. Add your website.*2\. Install the tracker.*3\. Check your installation/s);
  expect(html).toContain('Copy snippet');
  expect(html).toContain('Allowed origins and manual setup');
  expect(html).toContain('Content Security Policy (CSP)');
  expect(html.match(/aria-expanded="false"/g)).toHaveLength(4);
  expect(html.match(/hidden=""/g)).toHaveLength(4);
  expect(html).toContain('React');
  expect(html).toContain('Next.js');
});
