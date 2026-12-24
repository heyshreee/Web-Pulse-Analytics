import React from 'react';

export default function ProjectTabs({ shared, activeTab, onTabChange }) {
  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'analytics', label: 'Analytics' },
    { id: 'integration', label: 'Integration' },
    { id: 'settings', label: 'Settings' }
  ];

  return (
    <div className="inline-flex items-center p-0.5 rounded-md border border-[var(--wp-border-default)] bg-[var(--wp-bg-surface)] text-xs mb-1">
      {tabs.filter(({ id }) => !shared || ['overview', 'analytics'].includes(id)).map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            className={`h-6 px-3 rounded text-[11px] font-mono transition-colors focus-visible:outline-2 focus-visible:outline-[var(--wp-focus-ring)] ${
              isActive
                ? 'bg-[var(--wp-bg-active)] text-[var(--wp-text-primary)] border-b border-[#5e6ad2] font-medium'
                : 'text-[var(--wp-text-secondary)] hover:text-[var(--wp-text-primary)]'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
