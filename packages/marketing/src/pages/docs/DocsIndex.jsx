import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowRight, ArrowUpRight, Code2, Compass, Server, Shield, Zap } from 'lucide-react';
import { useDocs } from './locales/useDocs';
import CodeBlock from './CodeBlock';

const introductions = {
    en: ['Everything you need to', 'build with WebPulse', 'Set up tracking, send events, query analytics, and integrate WebPulse into your application.'],
    es: ['Todo lo que necesitas para', 'crear con WebPulse', 'Configura el seguimiento, envía eventos, consulta tus datos e integra WebPulse en tu aplicación.'],
    fr: ['Tout pour', 'développer avec WebPulse', 'Configurez le suivi, envoyez des événements, consultez vos statistiques et intégrez WebPulse à votre application.'],
    pt: ['Tudo para', 'criar com o WebPulse', 'Configure o rastreamento, envie eventos, consulte métricas e integre o WebPulse ao seu aplicativo.'],
    de: ['Alles für deine', 'Entwicklung mit WebPulse', 'Richte das Tracking ein, sende Ereignisse, frage Analysedaten ab und integriere WebPulse in deine Anwendung.'],
    ja: ['WebPulse での開発に', '必要なすべての情報', 'トラッキングの設定、イベントの送信、分析データの取得、アプリへの WebPulse の組み込みについて説明します。'],
    zh: ['使用 WebPulse 开发', '所需的全部指南', '设置跟踪、发送事件、查询分析数据并将 WebPulse 集成到你的应用中。'],
    ko: ['WebPulse 개발에', '필요한 모든 정보', '추적을 설정하고 이벤트를 전송하고 분석 데이터를 조회하는 방법과 앱에 WebPulse를 통합하는 방법을 알아보세요.'],
    ru: ['Всё для', 'разработки с WebPulse', 'Настройте отслеживание, отправляйте события, запрашивайте статистику и интегрируйте WebPulse в своё приложение.'],
};

const topics = [
    ['getting-started', Zap], ['tracking', Activity], ['api', Server],
    ['javascript', Code2], ['guides', Compass], ['security', Shield],
];

const steps = [
    ['Create project', '/docs/getting-started#quick-start'],
    ['Get tracking ID', '/docs/tracking#tracking-id'],
    ['Add tracker', '/docs/tracking#installation'],
    ['Send events', '/docs/tracking/events'],
    ['View analytics', '/docs/api/analytics'],
];

export default function DocsIndex() {
    const { language, t, content, link } = useDocs();
    const [heading, accent, description] = introductions[language];
    const guides = content.guides.sections.flatMap(section =>
        section.blocks.filter(block => block.type === 'links').flatMap(block => block.items));

    useEffect(() => {
        const previous = document.title;
        document.title = t('WebPulse Documentation');
        return () => { document.title = previous; };
    }, [t]);

    return (
        <div>
            <div className="mb-12 text-center">
                <p className="mkt-eyebrow mb-4">{t('Documentation')}</p>
                <h1 className="mkt-h1 !text-3xl sm:!text-4xl">
                    {heading}{' '}<span className="mkt-accent-text">{accent}</span>
                </h1>
                <p className="mkt-lead mx-auto mt-4 max-w-2xl">{description}</p>
                <div className="mt-8 flex flex-wrap justify-center gap-3">
                    <Link to={link('/docs/deployment')} className="mkt-btn mkt-btn-secondary mkt-btn-md">{t('Cloud or self-hosted?')}</Link>
                    <Link to={link('/docs/getting-started')} className="mkt-btn mkt-btn-primary mkt-btn-md">
                        {t('Read the guides')} <ArrowRight size={16} />
                    </Link>
                    <Link to={link('/docs/api')} className="mkt-btn mkt-btn-secondary mkt-btn-md">{t('API reference')}</Link>
                </div>
            </div>
            <div className="mkt-panel p-6">
                <h2 className="mb-5 flex items-center gap-2 text-lg font-semibold"><Zap size={19} /> {t('Start tracking in minutes')}</h2>
                <ol className="grid gap-px bg-[#292929] md:grid-cols-5">
                    {steps.map(([label, route], i) => (
                        <li key={route}>
                            <Link to={link(route)} className="flex h-full items-center gap-3 bg-[#101010] p-3 text-sm hover:bg-[#191919] md:flex-col md:items-start">
                                <span className="font-mono text-xs text-[#aaa]">0{i + 1}</span>{t(label)}
                            </Link>
                        </li>
                    ))}
                </ol>
                <Link to={link('/docs/getting-started#quick-start')} className="mkt-link mt-5">{t('Follow the quick start')} <ArrowRight size={15} /></Link>
            </div>
            <h2 className="mkt-h3 mb-5 mt-14">{t('All topics')}</h2>
            <div className="grid gap-4 sm:grid-cols-2">
                {topics.map(topic => {
                    const [key, Icon] = topic;
                    return (
                        <Link key={key} to={link('/docs/' + key)} className="mkt-card mkt-card-hover block p-6">
                            <Icon size={20} aria-hidden="true" />
                            <h3 className="mt-4 font-semibold">{content[key].title}</h3>
                            <p className="mt-2 text-sm leading-relaxed text-[#bbb]">{content[key].description}</p>
                        </Link>
                    );
                })}
            </div>
            <div className="my-14 grid items-center gap-5 sm:grid-cols-2">
                <div>
                    <h2 className="mkt-h3">{t('JavaScript Tracker')}</h2>
                    <Link to={link('/docs/javascript')} className="mkt-link mt-4">{t('View tracker documentation')} <ArrowRight size={15} /></Link>
                </div>
                <CodeBlock language="javascript" title="tracker.js" code={`tracker('init', 'YOUR_TRACKING_ID');\ntracker('track', 'page_view');`} />
            </div>
            <h2 className="mkt-h3 mb-4">{t('Developer Guides')}</h2>
            {guides.map(guide => (
                <Link key={guide.to} to={link(guide.to)} className="group block border-t border-[#292929] py-5">
                    <span className="flex items-center justify-between gap-3 font-semibold group-hover:underline">{guide.label}<ArrowUpRight size={17} /></span>
                    <p className="mt-2 text-sm text-[#bbb]">{guide.desc}</p>
                </Link>
            ))}
        </div>
    );
}
