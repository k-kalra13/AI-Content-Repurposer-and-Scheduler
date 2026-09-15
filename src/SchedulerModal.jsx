import React from 'react';

function SchedulerModal({ onClose }) {
  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl max-w-lg w-full p-6 relative">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <i className="fa-solid fa-calendar-days text-indigo-600"></i> Smart Social Media Scheduler
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-sm">
            <i className="fa-solid fa-xmark text-lg"></i>
          </button>
        </div>
        <p className="text-sm text-slate-600 mb-4">Manage and queue your optimized posts for automated publishing at peak engagement times.</p>
        
        <div className="space-y-3 mb-6">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center text-sm">
            <div>
              <span className="font-semibold text-slate-700 block">LinkedIn Queue</span>
              <span className="text-xs text-slate-500">Next slot: Today at 10:00 AM (Peak Engagement)</span>
            </div>
            <span className="text-xs bg-emerald-100 text-emerald-700 px-2.5 py-1 rounded-full font-medium">Active</span>
          </div>
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center text-sm">
            <div>
              <span className="font-semibold text-slate-700 block">Twitter / X Queue</span>
              <span className="text-xs text-slate-500">Next slot: Tomorrow at 2:30 PM</span>
            </div>
            <span className="text-xs bg-emerald-100 text-emerald-700 px-2.5 py-1 rounded-full font-medium">Active</span>
          </div>
        </div>

        <button onClick={onClose} className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold py-2.5 rounded-xl transition text-sm">
          Close Scheduler
        </button>
      </div>
    </div>
  );
}

export default SchedulerModal;
