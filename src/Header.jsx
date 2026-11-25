import React from 'react';

function Header({ onOpenScheduler, scheduledCount = 0 }) {
  return (
    <header className="bg-indigo-600 text-white shadow-md py-4 px-6 flex justify-between items-center sticky top-0 z-40">
      <div className="flex items-center space-x-3">
        <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center border border-white/20">
          <i className="fa-solid fa-wand-magic-sparkles text-xl text-white"></i>
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-wide leading-tight">AI Content Repurposer & Scheduler</h1>
          <p className="text-[11px] text-indigo-100 hidden sm:block">Repurpose raw thoughts into high-converting posts and queue them for peak engagement</p>
        </div>
      </div>
      <button 
        onClick={onOpenScheduler} 
        className="bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold py-2.5 px-4 rounded-xl transition flex items-center gap-2 shadow-sm border border-indigo-500/50"
      >
        <i className="fa-solid fa-calendar-days text-indigo-200"></i>
        <span>Smart Scheduler</span>
        {scheduledCount > 0 && (
          <span className="bg-emerald-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-2xs animate-pulse">
            {scheduledCount}
          </span>
        )}
      </button>
    </header>
  );
}

export default Header;
