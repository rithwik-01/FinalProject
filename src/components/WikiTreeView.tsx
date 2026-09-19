'use client';

import React, { useState } from 'react';
import { FaChevronRight, FaChevronDown } from 'react-icons/fa';

// Import interfaces from the page component
interface WikiPage {
  id: string;
  title: string;
  content: string;
  filePaths: string[];
  importance: 'high' | 'medium' | 'low';
  relatedPages: string[];
  parentId?: string;
  isSection?: boolean;
  children?: string[];
}

interface WikiSection {
  id: string;
  title: string;
  pages: string[];
  subsections?: string[];
}

interface WikiStructure {
  id: string;
  title: string;
  description: string;
  pages: WikiPage[];
  sections: WikiSection[];
  rootSections: string[];
}

interface WikiTreeViewProps {
  wikiStructure: WikiStructure;
  currentPageId: string | undefined;
  onPageSelect: (pageId: string) => void;
  messages?: {
    pages?: string;
    [key: string]: string | undefined;
  };
}

const WikiTreeView: React.FC<WikiTreeViewProps> = ({
  wikiStructure,
  currentPageId,
  onPageSelect,
}) => {
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    new Set(wikiStructure.rootSections)
  );

  const toggleSection = (sectionId: string, event: React.MouseEvent) => {
    event.stopPropagation();
    setExpandedSections(prev => {
      const newSet = new Set(prev);
      if (newSet.has(sectionId)) {
        newSet.delete(sectionId);
      } else {
        newSet.add(sectionId);
      }
      return newSet;
    });
  };

  const importanceDot = (importance: WikiPage['importance']) => (
    <span
      title={`${importance} importance`}
      className={`w-1.5 h-1.5 rounded-full mr-2 flex-shrink-0 ${
        importance === 'high'
          ? 'bg-[var(--primary)]'
          : importance === 'medium'
          ? 'bg-[var(--border-strong)]'
          : 'border border-[var(--border-strong)]'
      }`}
    >
      <span className="sr-only">{importance} importance</span>
    </span>
  );

  const pageButton = (page: WikiPage) => {
    const active = currentPageId === page.id;
    return (
      <button
        key={page.id}
        aria-current={active ? 'page' : undefined}
        title={page.title}
        className={`flex items-center w-full text-left px-3 py-1.5 min-h-8 rounded-md text-sm border-l-2 transition-colors duration-150 ${
          active
            ? 'bg-[var(--primary-soft)] text-[var(--primary)] font-medium border-[var(--primary)]'
            : 'text-[var(--text-primary)] hover:bg-[var(--surface-2)] border-transparent'
        }`}
        onClick={() => onPageSelect(page.id)}
      >
        {importanceDot(page.importance)}
        <span className="truncate">{page.title}</span>
      </button>
    );
  };

  const renderSection = (sectionId: string, level = 0) => {
    const section = wikiStructure.sections.find(s => s.id === sectionId);
    if (!section) return null;

    const isExpanded = expandedSections.has(sectionId);

    return (
      <div key={sectionId} className="mb-1">
        <button
          aria-expanded={isExpanded}
          title={section.title}
          className="flex items-center w-full text-left px-2 py-1.5 min-h-8 rounded-md text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-2)] transition-colors duration-150"
          onClick={(e) => toggleSection(sectionId, e)}
        >
          {isExpanded ? (
            <FaChevronDown className="mr-2 text-[10px] text-[var(--text-secondary)]" />
          ) : (
            <FaChevronRight className="mr-2 text-[10px] text-[var(--text-secondary)]" />
          )}
          <span className="truncate">{section.title}</span>
        </button>

        {isExpanded && (
          <div className={`ml-3 mt-0.5 space-y-0.5 ${level > 0 ? 'pl-2 border-l border-[var(--border)]' : ''}`}>
            {section.pages.map(pageId => {
              const page = wikiStructure.pages.find(p => p.id === pageId);
              return page ? pageButton(page) : null;
            })}

            {/* Render subsections recursively */}
            {section.subsections?.map(subsectionId =>
              renderSection(subsectionId, level + 1)
            )}
          </div>
        )}
      </div>
    );
  };

  // If there are no sections defined yet, or if sections/rootSections are empty arrays, fall back to the flat list view
  if (!wikiStructure.sections || wikiStructure.sections.length === 0 || !wikiStructure.rootSections || wikiStructure.rootSections.length === 0) {
    return (
      <ul className="space-y-0.5">
        {wikiStructure.pages.map(page => (
          <li key={page.id}>{pageButton(page)}</li>
        ))}
      </ul>
    );
  }

  return (
    <nav aria-label="Documentation pages" className="space-y-0.5">
      {wikiStructure.rootSections.map(sectionId => {
        const section = wikiStructure.sections.find(s => s.id === sectionId);
        if (!section) {
          console.warn(`WikiTreeView: Could not find section with id ${sectionId}`);
          return null;
        }
        return renderSection(sectionId);
      })}
    </nav>
  );
};

export default WikiTreeView;
