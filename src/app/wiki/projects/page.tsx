'use client';

import React from 'react';
import AppHeader from '@/components/AppHeader';
import ProcessedProjects from '@/components/ProcessedProjects';
import { useLanguage } from '@/contexts/LanguageContext';

export default function WikiProjectsPage() {
  const { messages } = useLanguage();

  return (
    <div className="min-h-screen bg-[var(--app-bg)]">
      <AppHeader widthClass="max-w-5xl" />
      <main className="max-w-5xl mx-auto px-4 md:px-6 py-8">
        <ProcessedProjects showHeader={true} messages={messages} className="" />
      </main>
    </div>
  );
}
