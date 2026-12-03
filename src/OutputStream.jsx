import React, { useState } from 'react';
import { PLATFORM_LIMITS } from './schedulerService';

function OutputStream({ 
  isProcessing, 
  generatedContent, 
  repurposeError = null,
  onRetry,
  selectedPlatforms, 
  onSchedulePost,
  onBatchSchedule,
  scheduledPosts = []
}) {
  const [copiedText, setCopiedText] = useState(null);
  const [batchScheduledSuccess, setBatchScheduledSuccess] = useState(false);

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedText(text);
      setTimeout(() => setCopiedText(null), 2000);
    });
  };

  const getPlatformBadgeStyle = (platform) => {
    switch(platform) {
      case 'Instagram': return 'bg-pink-100 text-pink-700 border border-pink-200';
      case 'Twitter': return 'bg-sky-100 text-sky-700 border border-sky-200';
      case 'LinkedIn': return 'bg-blue-100 text-blue-800 border border-blue-200';
      case 'YouTube': return 'bg-red-100 text-red-700 border border-red-200';
      default: return 'bg-slate-100 text-slate-700 border border-slate-200';
    }
  };

  const getPlatformIcon = (platform) => {
    switch(platform) {
      case 'Instagram': return 'fa-brands fa-instagram text-pink-600';
      case 'Twitter': return 'fa-brands fa-twitter text-sky-600';
      case 'LinkedIn': return 'fa-brands fa-linkedin-in text-blue-700';
      case 'YouTube': return 'fa-brands fa-youtube text-red-600';
      default: return 'fa-solid fa-globe text-slate-600';
    }
  };

  const isPostScheduled = (post) => {
    return scheduledPosts.find(
      p => p.status === 'scheduled' && 
           p.platform.toLowerCase() === post.platform.toLowerCase() && 
           (p.content.trim() === post.content.trim() || p.content.includes(post.content.slice(0, 40)))
    );
  };

  const handleBatchScheduleClick = async () => {
    if (!generatedContent || !generatedContent.platformPosts || generatedContent.platformPosts.length === 0) return;
    if (onBatchSchedule) {
      await onBatchSchedule(generatedContent.platformPosts);
      setBatchScheduledSuccess(true);
      setTimeout(() => setBatchScheduledSuccess(false), 3500);
    }
  };

  let statusText = "Waiting for raw text input...";
  if (isProcessing) statusText = "AI processing (Fixing grammar & formatting)...";
  else if (repurposeError) statusText = "Generation failed";
  else if (generatedContent) statusText = "Grammar corrected and reformatted successfully!";

  return (
    <div className="md:col-span-2 bg-white rounded-2xl shadow-sm border border-slate-200 p-6 flex flex-col">
      <h3 className="text-sm font-semibold text-slate-700 mb-4 flex items-center justify-between">
        <span><i className="fa-solid fa-spell-check text-indigo-500 mr-1"></i> Corrected & Formatted Output Stream</span>
        <span id="outputStatus" className="text-xs text-slate-400 font-normal">{statusText}</span>
      </h3>

      <div id="outputContainer" className="flex-grow flex flex-col gap-5 overflow-y-auto max-h-[640px] pr-1">
        {!isProcessing && !generatedContent && !repurposeError && (
          <div className="flex flex-col items-center justify-center h-full text-slate-400 border-2 border-dashed border-slate-100 rounded-xl p-12 text-center my-auto">
            <i className="fa-solid fa-file-pen text-4xl mb-2 text-slate-300"></i>
            <p className="text-sm font-medium text-slate-500">Your grammatically corrected and customized posts will show up here.</p>
            <p className="text-xs text-slate-400 mt-1">Slang and broken sentences will be automatically transformed into clean, platform-optimized English, ready to be scheduled.</p>
          </div>
        )}

        {!isProcessing && repurposeError && (
          <div className="flex flex-col items-center justify-center border border-red-200 bg-red-50/70 rounded-xl p-8 text-center my-auto">
            <i className="fa-solid fa-triangle-exclamation text-3xl mb-3 text-red-500"></i>
            <p className="text-sm font-semibold text-red-800">Could not generate repurposed content</p>
            <p className="text-xs text-red-600 mt-1 max-w-md">{repurposeError}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="mt-4 px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg transition flex items-center gap-1.5"
              >
                <i className="fa-solid fa-rotate-right"></i>
                <span>Try Again</span>
              </button>
            )}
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
            {/* Cleaned Core English Card */}
            <div className="border border-indigo-100 rounded-xl p-4 bg-indigo-50/40 relative">
              <div className="flex justify-between items-center mb-1.5">
                <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-indigo-100 text-indigo-700 flex items-center gap-1.5">
                  <i className="fa-solid fa-check-double"></i> Cleaned Core English Text
                </span>
                <span className="text-xs text-slate-400">Grammar fixed & normalized</span>
              </div>
              <p className="text-sm text-slate-700 italic leading-relaxed">"{generatedContent.baseEnglish}"</p>
            </div>

            {/* Batch Schedule Action Banner */}
            {generatedContent.platformPosts && generatedContent.platformPosts.length > 0 && (
              <div className="bg-gradient-to-r from-indigo-50 to-purple-50 border border-indigo-100 p-3.5 rounded-xl flex flex-wrap items-center justify-between gap-3 shadow-2xs">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center text-xs">
                    <i className="fa-solid fa-bolt"></i>
                  </span>
                  <div>
                    <h5 className="text-xs font-bold text-slate-800">
                      Auto-Schedule All Generated Posts
                    </h5>
                    <p className="text-[11px] text-slate-500">
                      Queue all {generatedContent.platformPosts.length} platforms at their optimal algorithm peak engagement times
                    </p>
                  </div>
                </div>

                <button
                  onClick={handleBatchScheduleClick}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold py-2 px-3.5 rounded-xl transition flex items-center gap-1.5 shadow-sm shadow-indigo-100"
                >
                  {batchScheduledSuccess ? (
                    <>
                      <i className="fa-solid fa-circle-check text-emerald-300"></i>
                      <span>All Posts Queued!</span>
                    </>
                  ) : (
                    <>
                      <i className="fa-regular fa-calendar-plus"></i>
                      <span>Queue All at Peak Times</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Generated Platform Posts */}
            {generatedContent.platformPosts.map((post, idx) => {
              const scheduledMatch = isPostScheduled(post);
              const limit = PLATFORM_LIMITS[post.platform] || 2000;
              const isOverLimit = post.content.length > limit;

              return (
                <div key={idx} className="border border-slate-200 rounded-xl p-4 bg-white shadow-sm relative group hover:border-indigo-200 transition">
                  <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-md flex items-center gap-1.5 ${getPlatformBadgeStyle(post.platform)}`}>
                        <i className={getPlatformIcon(post.platform)}></i> {post.platform === 'Twitter' ? 'Twitter / X' : post.platform} Post
                      </span>

                      {scheduledMatch && (
                        <span className="text-[11px] bg-emerald-100 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-md font-semibold flex items-center gap-1">
                          <i className="fa-solid fa-circle-check text-emerald-600"></i> Queued for {scheduledMatch.scheduledDate} {scheduledMatch.scheduledTime}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button 
                        onClick={() => onSchedulePost(post)}
                        className={`text-xs px-2.5 py-1 rounded-lg shadow-2xs transition flex items-center gap-1 ${
                          scheduledMatch 
                            ? 'text-indigo-700 bg-indigo-100/70 border border-indigo-200 hover:bg-indigo-100'
                            : 'text-indigo-600 hover:text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100/50'
                        }`}
                        title="Schedule or adjust time for this post"
                      >
                        <i className="fa-regular fa-calendar-plus"></i>
                        <span>{scheduledMatch ? 'Reschedule' : 'Schedule'}</span>
                      </button>

                      <button 
                        onClick={() => copyToClipboard(post.content)}
                        className="text-xs text-slate-500 hover:text-indigo-600 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-lg shadow-2xs transition w-20 flex items-center justify-center gap-1"
                      >
                        {copiedText === post.content ? (
                          <><i className="fa-solid fa-check text-green-600"></i> Copied!</>
                        ) : (
                          <><i className="fa-regular fa-copy"></i> Copy</>
                        )}
                      </button>
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed mb-2.5">{post.content}</p>

                  <div className="flex justify-between items-center text-[11px] text-slate-400 pt-2 border-t border-slate-100">
                    <span className={isOverLimit ? 'text-red-500 font-semibold' : ''}>
                      {post.content.length} / {limit} characters
                    </span>
                    <span className="text-slate-400">Ready for automated publishing</span>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}

export default OutputStream;
