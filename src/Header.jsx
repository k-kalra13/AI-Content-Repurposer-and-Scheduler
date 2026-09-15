import React from 'react';

function Header({ onOpenScheduler }) {
  return (
    <header className="bg-indigo-600 text-white shadow-md py-4 px-6 flex justify-between items-center">
      <div className="flex items-center space-x-2">
        <i className="fa-solid fa-wand-magic-sparkles text-2xl"></i>
        <h1 className="text-xl font-bold tracking-wide">AI Content Repurposer</h1>
      </div>
      <button 
        onClick={onOpenScheduler} 
        className="bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold py-2 px-4 rounded-xl transition flex items-center gap-2 shadow-sm"
      >
        <i className="fa-solid fa-calendar-days"></i> Smart Scheduler
      </button>
    </header>
  );
}

export default Header;
