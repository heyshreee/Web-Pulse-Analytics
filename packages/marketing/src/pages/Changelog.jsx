import Markdown from 'react-markdown';
import MarketingShell from '../components/marketing/MarketingShell';
import changes from '../../../../CHANGELOG.md?raw';

export default function Changelog() {
  return (
    <MarketingShell>
      <div className="mkt-container py-16 sm:py-24">
        <article className="release-notes mx-auto max-w-3xl">
          <Markdown skipHtml>{changes}</Markdown>
        </article>
      </div>
    </MarketingShell>
  );
}
