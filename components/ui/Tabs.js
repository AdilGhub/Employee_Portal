'use client';

export default function Tabs({ tabs = [], activeTab, onChange }) {
  return (
    <div className="ds-tabs" role="tablist">
      {tabs.map((tab) => {
        const isActive = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            className={`ds-tab ${isActive ? 'ds-tab-active' : ''}`.trim()}
            onClick={() => onChange(tab.id)}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
