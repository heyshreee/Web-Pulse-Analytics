import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown, Cloud, Server, Layers } from 'lucide-react';

const destinations = [
  { to: '/features', title: 'Features', detail: 'Explore the dashboard', icon: <Layers size={19} aria-hidden="true" /> },
  { to: '/cloud', title: 'Cloud', detail: 'Managed analytics', icon: <Cloud size={19} aria-hidden="true" /> },
  { to: '/self-hosted', title: 'Self-Hosted', detail: 'Your infrastructure', icon: <Server size={19} aria-hidden="true" /> },
];

export default function DeployMenu({ mobile = false, onNavigate }) {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);
  const id = mobile ? 'mobile-deploy-links' : 'deploy-links';
  const active = destinations.some(item => item.to === pathname);

  useEffect(() => {
    if (!open) return;
    function dismiss(event) {
      if (!root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [open]);

  return (
    <div ref={root} className={mobile ? 'border-b border-white/10' : 'relative'}
      onKeyDown={event => {
        if (open && event.key === 'Escape') {
          event.stopPropagation();
          setOpen(false);
          trigger.current.focus();
        }
      }}>
      <button ref={trigger} type="button" aria-expanded={open} aria-controls={id}
        onClick={() => setOpen(!open)}
        className={`flex cursor-pointer items-center gap-1.5 font-medium hover:text-white focus-visible:outline-white ${mobile ? 'w-full justify-between py-3.5 text-base' : 'py-2 text-[13px]'} ${active || open ? 'text-white' : 'text-[#8A8F98]'}`}>
        Product
        <ChevronDown size={14} className={open ? 'rotate-180' : ''} aria-hidden="true" />
      </button>
      <div id={id} hidden={!open} className={mobile ? 'pb-3' : 'absolute left-1/2 top-full mt-2 w-64 rounded-lg -translate-x-1/2 border border-[#292929] bg-[#0E0E11] p-1'}>
        {destinations.map(item => (
          <Link key={item.to} to={item.to} aria-label={item.title}
            aria-current={pathname === item.to ? 'page' : undefined}
            onClick={() => { setOpen(false); onNavigate?.(); }}
            className="flex items-center gap-3 p-3 text-sm text-[#ededed] hover:bg-[#181818] focus-visible:bg-[#181818]">
            {item.icon}
            <span>{item.title}<span className="block text-xs text-[#8A8F98]">{item.detail}</span></span>
          </Link>
        ))}
      </div>
    </div>
  );
}
