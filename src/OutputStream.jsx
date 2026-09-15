import React, { useState } from 'react';

function OutputStream({ isProcessing, generatedContent, selectedPlatforms, onOpenScheduler }) {
  const [copiedText, setCopiedText] = useState(null);

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedText(text);
      setTimeout(() => setCopiedText(null), 2000);
    });
  };

  const getPlatformBadgeStyle = (platform) => {
    switch(platform) {
        case 'Instagram': return 'bg-pink-100 text-pink-700';
        case 'Twitter': return 'bg-sky-100 text-sky-700';
        case 'LinkedIn': return 'bg-blue-100 text-blue-800';
        default: return 'bg-slate-100 text-slate-700';
    }
  };

  const getPlatformIcon = (platform) => {
    switch(platform) {
        case 'Instagram': return 'fa-brands fa-instagram';
        case 'Twitter': return 'fa-brands fa-twitter';
        case 'LinkedIn': return 'fa-brands fa-linkedin-in';
        default: return 'fa-solid fa-globe';
    }
  };

  let statusText = "Waiting for raw text input...";
  if (isProcessing) statusText = "AI processing (Fixing grammar & formatting)...";
  else if (generatedContent) statusText = "Grammar corrected and reformatted successfully!";

  return (
    <div className="md:col-span-2 bg-white rounded-2xl shadow-sm border border-slate-200 p-6 flex flex-col">
      <h3 className="text-sm font-semibold text-slate-700 mb-4 flex items-center justify-between">
        <span><i className="fa-solid fa-spell-check text-indigo-500 mr-1"></i> Corrected & Formatted Output Stream</span>
        <span id="outputStatus" className="text-xs text-slate-400 font-normal">{statusText}</span>
      </h3>

      <div id="outputContainer" className="flex-grow flex flex-col gap-5 overflow-y-auto max-h-[600px]">
        {!isProcessing && !generatedContent && (
          <div className="flex flex-col items-center justify-center h-full text-slate-400 border-2 border-dashed border-slate-100 rounded-xl p-12 text-center my-auto">
            <i className="fa-solid fa-file-pen text-4xl mb-2 text-slate-300"></i>
            <p className="text-sm font-medium text-slate-500">Your grammatically corrected and customized posts will show up here.</p>
            <p className="text-xs text-slate-400 mt-1">Slang and broken sentences will be automatically transformed into clean, platform-optimized English.</p>
          </div>
        )}

        {isProcessing && (
          <div className="flex flex-col items-center justify-center h-56 text-indigo-500">
            <i className="fa-solid fa-circle-notch fa-spin text-3xl mb-3"></i>
            <p className="text-sm font-medium">Cleaning up grammar and refactoring prose for {selectedPlatforms.join(', ')}...</p>
          </div>
        )}

        {!isProcessing && generatedContent && (
          <>
            <div className="border border-indigo-100 rounded-xl p-4 bg-indigo-50/30 relative">
              <div className="flex justify-between items-center mb-1">
                <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-indigo-100 text-indigo-700 flex items-center gap-1.5">
                  <i className="fa-solid fa-check-double"></i> Cleaned Core English Text
                </span>
                <span className="text-xs text-slate-400">Grammar fixed & normalized</span>
              </div>
              <p className="text-sm text-slate-700 italic">"{generatedContent.baseEnglish}"</p>
            </div>

            {generatedContent.platformPosts.map((post, idx) => (
              <div key={idx} className="border border-slate-200 rounded-xl p-4 bg-white shadow-sm relative group">
                <div className="flex justify-between items-center mb-2">
                  <span className={`text-xs font-bold px-2.5 py-1 rounded-md flex items-center gap-1.5 ${getPlatformBadgeStyle(post.platform)}`}>
                    <i className={getPlatformIcon(post.platform)}></i> {post.platform} Post
                  </span>
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={onOpenScheduler}
                      className="text-xs text-indigo-600 hover:text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-lg shadow-sm transition"
                    >
                      <i className="fa-regular fa-calendar-plus mr-1"></i> Schedule
                    </button>
                    <button 
                      onClick={() => copyToClipboard(post.content)}
                      className="text-xs text-slate-500 hover:text-indigo-600 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-lg shadow-sm transition w-20"
                    >
                      {copiedText === post.content ? (
                        <><i className="fa-solid fa-check text-green-600 mr-1"></i> Copied!</>
                      ) : (
                        <><i className="fa-regular fa-copy mr-1"></i> Copy</>
                      )}
                    </button>
                  </div>
                </div>
                <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">{post.content}</p>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

export default OutputStream;
