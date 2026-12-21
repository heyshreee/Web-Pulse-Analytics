import { Link } from 'react-router-dom';

export default function Logo({ to = '/', label = 'WebPulse', className = '' }) {
    return (
        <Link
            to={to === '/' && ['docs.webpulseanalytics.tech', 'www.docs.webpulseanalytics.tech'].includes(globalThis.location?.hostname)
                ? 'https://www.webpulseanalytics.tech/' : to}
            className={`inline-flex items-center gap-2.5 group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FFFFFF] rounded-[2px] ${className}`.trim()}
        >
            <span className="relative flex h-7 items-center justify-center shrink-0">
                <img
                    src="/logo-128.png" width="28" height="28"
                    alt="WebPulse mark"
                    className="h-7 w-7 rounded-[25%] ring-1 ring-white/20 object-contain"
                    decoding="async"
                />
            </span>
            <span className="text-[17px] font-semibold tracking-[-0.025em] text-[#F5F5F4] font-display">
                {label}
            </span>
        </Link>
    );
}
