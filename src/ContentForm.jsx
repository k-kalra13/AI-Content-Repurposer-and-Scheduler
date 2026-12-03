import React from 'react';

function ContentForm({
  rawThoughts,
  setRawThoughts,
  selectedPlatforms,
  setSelectedPlatforms,
  wordCount,
  setWordCount,
  onGenerate,
  isProcessing = false
}) {
  const platforms = [
    { id: 'Instagram', icon: 'fa-instagram', colorClass: 'text-pink-600' },
    { id: 'Twitter', icon: 'fa-twitter', colorClass: 'text-sky-500' },
    { id: 'LinkedIn', icon: 'fa-linkedin-in', colorClass: 'text-blue-700' },
    { id: 'YouTube', icon: 'fa-youtube', colorClass: 'text-red-600' }
  ];

  const togglePlatform = (platform) => {
    if (selectedPlatforms.includes(platform)) {
      setSelectedPlatforms(selectedPlatforms.filter(p => p !== platform));
    } else {
      setSelectedPlatforms([...selectedPlatforms, platform]);
    }
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 flex flex-col justify-between">
      <div>
        <div className="mb-5">
          <label htmlFor="rawThoughts" className="block text-sm font-semibold text-slate-700 mb-2">
            <i className="fa-solid fa-brain text-indigo-500 mr-1"></i> Raw Thoughts / Brain Dump
          </label>
          <textarea 
            id="rawThoughts" 
            rows="5" 
            className="w-full p-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none text-slate-700 text-sm resize-none"
            placeholder="e.g., u knw yesterday i was thinking how coding is like gym u dont see results on day 1 but after months u look back and bam u built an app..."
            value={rawThoughts}
            onChange={(e) => setRawThoughts(e.target.value)}
          ></textarea>
        </div>

        <div className="mb-5">
          <label className="block text-sm font-semibold text-slate-700 mb-2">
            <i className="fa-solid fa-share-nodes text-indigo-500 mr-1"></i> Target Platforms
          </label>
          <div className="grid grid-cols-1 gap-2">
            {platforms.map(p => {
              const isSelected = selectedPlatforms.includes(p.id);
              return (
                <label 
                  key={p.id}
                  className={`flex items-center p-2.5 border rounded-xl cursor-pointer hover:bg-slate-50 transition platform-label ${
                    isSelected ? 'border-indigo-600 bg-indigo-50/50' : 'border-slate-200'
                  }`}
                >
                  <input 
                    type="checkbox" 
                    name="platform" 
                    value={p.id} 
                    className="hidden peer"
                    checked={isSelected}
                    onChange={() => togglePlatform(p.id)}
                  />
                  <span className={`text-sm flex items-center gap-2 ${isSelected ? `${p.colorClass} font-bold` : ''}`}>
                    <i className={`fa-brands ${p.icon} w-5`}></i> {p.id === 'Twitter' ? 'Twitter / X' : p.id}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="mb-6">
          <label htmlFor="wordCount" className="block text-sm font-semibold text-slate-700 mb-2">
            <i className="fa-solid fa-text-width text-indigo-500 mr-1"></i> Target Word Length
          </label>
          <select 
            id="wordCount" 
            className="w-full p-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:outline-none text-slate-700 text-sm bg-white"
            value={wordCount}
            onChange={(e) => setWordCount(e.target.value)}
          >
            <option value="short">Short & Punchy (&lt; 50 words)</option>
            <option value="medium">Standard (50 - 150 words)</option>
            <option value="long">Detailed / Long-form (150 - 300 words)</option>
          </select>
        </div>
      </div>

      <button 
        onClick={onGenerate}
        disabled={isProcessing}
        id="generateBtn" 
        className="w-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold py-3 rounded-xl transition duration-200 flex items-center justify-center space-x-2 shadow-lg shadow-indigo-100"
      >
        <i className={`fa-solid ${isProcessing ? 'fa-circle-notch fa-spin' : 'fa-wand-magic'}`}></i>
        <span>{isProcessing ? 'Generating...' : 'Clean, Format & Repurpose'}</span>
      </button>
    </div>
  );
}

export default ContentForm;
