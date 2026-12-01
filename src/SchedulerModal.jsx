import React, { useState, useEffect, useCallback } from 'react';
import { 
  PEAK_HOURS, 
  PLATFORM_LIMITS, 
  getNextPeakSlot, 
  formatScheduledTime,
  getYouTubeStatus,
  getYouTubeAuthUrl,
  disconnectYouTube,
  uploadVideoFile,
  generateYouTubeShort,
  getVideoPreviewUrl
} from './schedulerService';

function SchedulerModal({ 
  onClose, 
  posts = [], 
  onAddPost, 
  onUpdatePost, 
  onDeletePost, 
  onPublishNow, 
  initialDraft = null,
  onClearDraft
}) {
  const [activeTab, setActiveTab] = useState(initialDraft ? 'compose' : 'queue');
  const [filterPlatform, setFilterPlatform] = useState('All');
  const [toastMessage, setToastMessage] = useState(null);
  const [toastType, setToastType] = useState('success');

  // Compose / Edit state
  const [editingPostId, setEditingPostId] = useState(null);
  const [platform, setPlatform] = useState('LinkedIn');
  const [content, setContent] = useState('');
  const [scheduledDate, setScheduledDate] = useState('');
  const [scheduledTime, setScheduledTime] = useState('');
  const [isPeakTime, setIsPeakTime] = useState(false);

  // YouTube-specific compose & connection states
  const [ytStatus, setYtStatus] = useState({ configured: false, connected: false, missing: [], channelTitle: null });
  const [videoTitle, setVideoTitle] = useState('');
  const [privacyStatus, setPrivacyStatus] = useState('private');
  const [videoPath, setVideoPath] = useState(null);
  const [videoFilename, setVideoFilename] = useState(null);
  const [videoOriginalName, setVideoOriginalName] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [isUploadingVideo, setIsUploadingVideo] = useState(false);
  const [isGeneratingShort, setIsGeneratingShort] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [autoGenerateShort, setAutoGenerateShort] = useState(true);
  const [shortVoice, setShortVoice] = useState('en-US-AndrewMultilingualNeural');
  const [shortMeta, setShortMeta] = useState(null);
  const [useYouTubeNativeSchedule, setUseYouTubeNativeSchedule] = useState(false);
  const [publishingId, setPublishingId] = useState(null);
  const [previewingQueueId, setPreviewingQueueId] = useState(null);

  const showToast = useCallback((msg, type = 'success') => {
    setToastType(type);
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  }, []);

  const refreshYouTubeStatus = useCallback(async () => {
    const status = await getYouTubeStatus();
    setYtStatus(status);
  }, []);

  useEffect(() => {
    refreshYouTubeStatus();

    const handleAuthMessage = (event) => {
      if (event.data && event.data.type === 'YOUTUBE_AUTH_SUCCESS') {
        refreshYouTubeStatus();
        showToast(`YouTube connected: ${event.data.channelTitle || 'Success'}!`);
      }
    };

    window.addEventListener('message', handleAuthMessage);
    return () => window.removeEventListener('message', handleAuthMessage);
  }, [refreshYouTubeStatus, showToast]);

  // Initialize draft when modal opens or initialDraft changes
  useEffect(() => {
    if (initialDraft) {
      setActiveTab('compose');
      setEditingPostId(initialDraft.id || null);
      const chosenPlatform = initialDraft.platform || 'LinkedIn';
      setPlatform(chosenPlatform);
      setContent(initialDraft.content || '');
      setVideoTitle(initialDraft.videoTitle || '');
      setPrivacyStatus(initialDraft.privacyStatus || 'private');
      setVideoPath(initialDraft.videoPath || null);
      setVideoFilename(initialDraft.videoFilename || null);
      setVideoOriginalName(initialDraft.videoOriginalName || null);
      setPreviewUrl(initialDraft.videoFilename ? getVideoPreviewUrl(initialDraft.videoFilename) : null);
      setAutoGenerateShort(initialDraft.autoGenerateShort !== false);
      setShortMeta(null);

      if (initialDraft.scheduledDate && initialDraft.scheduledTime) {
        setScheduledDate(initialDraft.scheduledDate);
        setScheduledTime(initialDraft.scheduledTime);
        setIsPeakTime(Boolean(initialDraft.isPeakTime));
      } else {
        const peak = getNextPeakSlot(chosenPlatform);
        setScheduledDate(peak.date);
        setScheduledTime(peak.time);
        setIsPeakTime(true);
      }
    } else {
      const today = new Date().toISOString().split('T')[0];
      const peak = getNextPeakSlot('LinkedIn');
      setScheduledDate(peak.date || today);
      setScheduledTime(peak.time || '10:00');
      setIsPeakTime(true);
    }
  }, [initialDraft]);

  const handlePlatformChange = (newPlatform) => {
    setPlatform(newPlatform);
    const peak = getNextPeakSlot(newPlatform);
    setScheduledDate(peak.date);
    setScheduledTime(peak.time);
    setIsPeakTime(true);
  };

  const handleApplyPeakSlot = (slotTime) => {
    setScheduledTime(slotTime);
    setIsPeakTime(true);
    showToast(`Peak slot ${slotTime} applied!`);
  };

  const handleConnectYouTube = () => {
    if (!ytStatus.configured) {
      showToast('Add YOUTUBE_CLIENT_ID & YOUTUBE_CLIENT_SECRET to server/.env first.', 'error');
      return;
    }
    window.open(getYouTubeAuthUrl(), 'youtube-oauth', 'width=560,height=680');
  };

  const handleDisconnectYouTube = async () => {
    try {
      await disconnectYouTube();
      await refreshYouTubeStatus();
      showToast('YouTube account disconnected.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleGenerateShort = async () => {
    if (!videoTitle.trim() && !content.trim()) {
      showToast('Enter a Video Title or Description first to generate a Short.', 'error');
      return;
    }

    setIsGeneratingShort(true);
    try {
      const generated = await generateYouTubeShort({
        title: videoTitle.trim() || content.trim().split('\n')[0],
        description: content.trim() || videoTitle.trim(),
        voice: shortVoice
      });
      setVideoPath(generated.videoPath);
      setVideoFilename(generated.videoFilename);
      setVideoOriginalName(generated.videoOriginalName);
      setPreviewUrl(generated.previewUrl);
      setShortMeta({
        durationSec: generated.durationSec,
        sceneCount: generated.sceneCount,
        scriptProvider: generated.scriptProvider,
        ttsProvider: generated.ttsProvider
      });
      showToast(`Generated ${generated.durationSec}s 9:16 Short and attached automatically!`);
    } catch (err) {
      showToast(err.message || 'Failed to generate Short video', 'error');
    } finally {
      setIsGeneratingShort(false);
    }
  };

  const handleVideoFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingVideo(true);
    try {
      const uploaded = await uploadVideoFile(file);
      setVideoPath(uploaded.videoPath);
      setVideoFilename(uploaded.videoFilename);
      setVideoOriginalName(uploaded.videoOriginalName);
      setPreviewUrl(uploaded.previewUrl || getVideoPreviewUrl(uploaded.videoFilename));
      setShortMeta(null);
      if (!videoTitle.trim()) {
        const cleanFileName = uploaded.videoOriginalName.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
        setVideoTitle(cleanFileName);
      }
      showToast(`Video attached: ${uploaded.videoOriginalName}`);
    } catch (err) {
      showToast(err.message || 'Failed to attach video file', 'error');
    } finally {
      setIsUploadingVideo(false);
    }
  };

  const handleEditClick = (post) => {
    setEditingPostId(post.id);
    setPlatform(post.platform);
    setContent(post.content);
    setScheduledDate(post.scheduledDate);
    setScheduledTime(post.scheduledTime);
    setIsPeakTime(Boolean(post.isPeakTime));
    setVideoTitle(post.videoTitle || '');
    setPrivacyStatus(post.privacyStatus || 'private');
    setVideoPath(post.videoPath || null);
    setVideoFilename(post.videoFilename || null);
    setVideoOriginalName(post.videoOriginalName || null);
    setPreviewUrl(post.videoFilename ? getVideoPreviewUrl(post.videoFilename) : null);
    setAutoGenerateShort(post.autoGenerateShort !== false);
    setShortMeta(null);
    setUseYouTubeNativeSchedule(false);
    setActiveTab('compose');
  };

  const handleResetForm = () => {
    setEditingPostId(null);
    setContent('');
    setVideoTitle('');
    setPrivacyStatus('private');
    setVideoPath(null);
    setVideoFilename(null);
    setVideoOriginalName(null);
    setPreviewUrl(null);
    setShortMeta(null);
    setAutoGenerateShort(true);
    setUseYouTubeNativeSchedule(false);
    const peak = getNextPeakSlot(platform);
    setScheduledDate(peak.date);
    setScheduledTime(peak.time);
    setIsPeakTime(true);
    if (onClearDraft) onClearDraft();
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();

    if (!content.trim()) {
      alert('Please enter some content (or video description) for your post.');
      return;
    }
    if (!scheduledDate || !scheduledTime) {
      alert('Please select a scheduled date and time.');
      return;
    }
    if (platform === 'YouTube' && useYouTubeNativeSchedule && !videoPath && !autoGenerateShort) {
      showToast('Attach a video or enable auto-generate Short before using YouTube Native Schedule.', 'error');
      return;
    }

    const limit = PLATFORM_LIMITS[platform] || 2000;
    if (content.length > limit) {
      const confirmContinue = window.confirm(
        `This post is ${content.length} characters, which exceeds the ${platform} limit of ${limit} characters. Do you still want to schedule it?`
      );
      if (!confirmContinue) return;
    }

    const payload = {
      platform,
      content: content.trim(),
      scheduledDate,
      scheduledTime,
      isPeakTime,
      ...(platform === 'YouTube' ? {
        videoTitle: videoTitle.trim() || content.trim().split('\n')[0].slice(0, 95),
        privacyStatus,
        videoPath,
        videoFilename,
        videoOriginalName,
        autoGenerateShort,
        useYouTubeNativeSchedule
      } : {})
    };

    setIsSubmitting(true);
    try {
      if (editingPostId) {
        await onUpdatePost(editingPostId, payload);
        showToast('Post updated successfully!');
      } else {
        const created = await onAddPost(payload);
        showToast(
          platform === 'YouTube' && useYouTubeNativeSchedule
            ? 'Short generated, uploaded & natively scheduled on YouTube!'
            : created?.autoGeneratedShort
              ? '9:16 Short auto-generated, attached & scheduled!'
              : 'Post added to schedule queue!'
        );
      }

      handleResetForm();
      setActiveTab('queue');
    } catch (err) {
      showToast(err.message || 'Failed to save scheduled post', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePublishNow = async (id) => {
    setPublishingId(id);
    try {
      await onPublishNow(id);
      showToast('🚀 Published successfully!');
    } catch (err) {
      showToast(err.message || 'Publish failed', 'error');
    } finally {
      setPublishingId(null);
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to remove this post from the schedule?')) {
      await onDeletePost(id);
      showToast('Post removed from queue.');
    }
  };

  const handleRequeue = (post) => {
    const peak = getNextPeakSlot(post.platform);
    setEditingPostId(null);
    setPlatform(post.platform);
    setContent(post.content);
    setVideoTitle(post.videoTitle || '');
    setPrivacyStatus(post.privacyStatus || 'private');
    setVideoPath(null);
    setVideoOriginalName(null);
    setScheduledDate(peak.date);
    setScheduledTime(peak.time);
    setIsPeakTime(true);
    setActiveTab('compose');
  };

  // Filter lists
  const scheduledPosts = posts.filter(p => p.status === 'scheduled');
  const publishedPosts = posts.filter(p => p.status === 'published');

  const filteredUpcoming = scheduledPosts.filter(p => {
    if (filterPlatform === 'All') return true;
    return p.platform.toLowerCase() === filterPlatform.toLowerCase();
  });

  const filteredPublished = publishedPosts.filter(p => {
    if (filterPlatform === 'All') return true;
    return p.platform.toLowerCase() === filterPlatform.toLowerCase();
  });

  const getPlatformBadge = (plat) => {
    switch (plat) {
      case 'LinkedIn':
        return {
          bg: 'bg-blue-100 text-blue-800 border-blue-200',
          icon: 'fa-brands fa-linkedin-in text-blue-700'
        };
      case 'Twitter':
        return {
          bg: 'bg-sky-100 text-sky-800 border-sky-200',
          icon: 'fa-brands fa-twitter text-sky-600'
        };
      case 'Instagram':
        return {
          bg: 'bg-pink-100 text-pink-800 border-pink-200',
          icon: 'fa-brands fa-instagram text-pink-600'
        };
      case 'YouTube':
        return {
          bg: 'bg-red-100 text-red-800 border-red-200',
          icon: 'fa-brands fa-youtube text-red-600'
        };
      default:
        return {
          bg: 'bg-slate-100 text-slate-800 border-slate-200',
          icon: 'fa-solid fa-globe text-slate-600'
        };
    }
  };

  const charLimit = PLATFORM_LIMITS[platform] || 2000;
  const isOverLimit = content.length > charLimit;
  const todayStr = new Date().toISOString().split('T')[0];

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full h-[88vh] flex flex-col overflow-hidden relative border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
        
        {/* Toast Alert */}
        {toastMessage && (
          <div className={`absolute top-4 left-1/2 -translate-x-1/2 z-50 text-white text-xs font-semibold py-2 px-4 rounded-full shadow-lg flex items-center gap-2 border ${
            toastType === 'error'
              ? 'bg-red-600 border-red-500'
              : 'bg-slate-900 border-slate-700'
          }`}>
            <i className={`fa-solid ${toastType === 'error' ? 'fa-triangle-exclamation text-amber-200' : 'fa-circle-check text-emerald-400'}`}></i>
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Modal Header */}
        <div className="p-5 border-b border-slate-200 bg-slate-50/70 flex justify-between items-center">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
                <i className="fa-solid fa-calendar-days text-base"></i>
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 leading-tight">
                  Smart Social Media Scheduler
                </h3>
                <p className="text-xs text-slate-500">
                  Plan, automate, and upload content including YouTube videos at peak hours
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* YouTube Connected Pill */}
            {ytStatus.connected ? (
              <span className="hidden md:inline-flex items-center gap-1.5 text-xs bg-red-50 text-red-700 border border-red-200 px-2.5 py-1.5 rounded-xl font-medium">
                <i className="fa-brands fa-youtube text-red-600"></i>
                <span className="max-w-[120px] truncate">{ytStatus.channelTitle}</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setPlatform('YouTube');
                  setActiveTab('compose');
                }}
                className="hidden md:inline-flex items-center gap-1.5 text-xs bg-white hover:bg-red-50 text-slate-600 hover:text-red-700 border border-slate-200 hover:border-red-200 px-2.5 py-1.5 rounded-xl font-medium transition"
                title="Connect your YouTube channel"
              >
                <i className="fa-brands fa-youtube text-red-500"></i>
                <span>Connect YouTube</span>
              </button>
            )}

            {/* Quick stats pills */}
            <div className="hidden sm:flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-slate-200 text-xs shadow-2xs">
              <span className="font-semibold text-indigo-600 flex items-center gap-1">
                <i className="fa-solid fa-clock"></i> {scheduledPosts.length} Queued
              </span>
              <span className="text-slate-300">|</span>
              <span className="text-emerald-600 font-semibold flex items-center gap-1">
                <i className="fa-solid fa-circle-check"></i> {publishedPosts.length} Published
              </span>
            </div>

            <button 
              onClick={onClose} 
              className="text-slate-400 hover:text-slate-700 w-8 h-8 rounded-lg flex items-center justify-center hover:bg-slate-200/60 transition"
              title="Close modal"
            >
              <i className="fa-solid fa-xmark text-lg"></i>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-200 px-6 bg-white gap-6 text-sm font-medium">
          <button
            onClick={() => setActiveTab('queue')}
            className={`py-3.5 border-b-2 transition flex items-center gap-2 ${
              activeTab === 'queue'
                ? 'border-indigo-600 text-indigo-600 font-bold'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <i className="fa-solid fa-list-check"></i>
            <span>Upcoming Queue</span>
            <span className={`text-xs px-2 py-0.5 rounded-full ${activeTab === 'queue' ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-600'}`}>
              {scheduledPosts.length}
            </span>
          </button>

          <button
            onClick={() => {
              if (activeTab !== 'compose') handleResetForm();
              setActiveTab('compose');
            }}
            className={`py-3.5 border-b-2 transition flex items-center gap-2 ${
              activeTab === 'compose'
                ? 'border-indigo-600 text-indigo-600 font-bold'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <i className="fa-solid fa-plus-circle"></i>
            <span>{editingPostId ? 'Edit Scheduled Post' : 'Schedule New Post'}</span>
          </button>

          <button
            onClick={() => setActiveTab('history')}
            className={`py-3.5 border-b-2 transition flex items-center gap-2 ${
              activeTab === 'history'
                ? 'border-indigo-600 text-indigo-600 font-bold'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <i className="fa-solid fa-clock-rotate-left"></i>
            <span>Published History</span>
            <span className={`text-xs px-2 py-0.5 rounded-full ${activeTab === 'history' ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-600'}`}>
              {publishedPosts.length}
            </span>
          </button>
        </div>

        {/* Tab Contents */}
        <div className="flex-1 overflow-y-auto p-6 bg-slate-50/50">
          
          {/* TAB 1: UPCOMING QUEUE */}
          {activeTab === 'queue' && (
            <div className="space-y-4">
              {/* Filter controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
                  <i className="fa-solid fa-filter text-slate-400"></i>
                  <span>Filter:</span>
                  {['All', 'LinkedIn', 'Twitter', 'Instagram', 'YouTube'].map(plat => (
                    <button
                      key={plat}
                      onClick={() => setFilterPlatform(plat)}
                      className={`px-2.5 py-1 rounded-lg transition text-xs ${
                        filterPlatform === plat 
                          ? 'bg-indigo-600 text-white shadow-2xs' 
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {plat === 'Twitter' ? 'Twitter / X' : plat}
                    </button>
                  ))}
                </div>

                <button
                  onClick={() => {
                    handleResetForm();
                    setActiveTab('compose');
                  }}
                  className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold py-1.5 px-3 rounded-lg border border-indigo-200 transition flex items-center gap-1.5"
                >
                  <i className="fa-solid fa-plus"></i>
                  <span>New Post</span>
                </button>
              </div>

              {/* Queue List */}
              {filteredUpcoming.length === 0 ? (
                <div className="bg-white rounded-2xl border-2 border-dashed border-slate-200 p-12 text-center my-6">
                  <div className="w-14 h-14 bg-indigo-50 text-indigo-500 rounded-full flex items-center justify-center mx-auto mb-3 text-2xl">
                    <i className="fa-regular fa-calendar-check"></i>
                  </div>
                  <h4 className="text-base font-bold text-slate-800 mb-1">No posts scheduled yet</h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto mb-5">
                    Generate content with our AI repurposer, or manually queue a post or YouTube video to publish at peak engagement times.
                  </p>
                  <button
                    onClick={() => {
                      handleResetForm();
                      setActiveTab('compose');
                    }}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold py-2 px-4 rounded-xl shadow-md shadow-indigo-100 transition inline-flex items-center gap-2"
                  >
                    <i className="fa-solid fa-plus"></i> Schedule Your First Post
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4">
                  {filteredUpcoming.map(post => {
                    const badge = getPlatformBadge(post.platform);
                    const timeInfo = formatScheduledTime(post.scheduledDate, post.scheduledTime, post.scheduledDateTime);
                    const limit = PLATFORM_LIMITS[post.platform] || 2000;
                    const isPublishingThis = publishingId === post.id;
                    
                    return (
                      <div 
                        key={post.id}
                        className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm hover:border-indigo-200 transition group flex flex-col justify-between"
                      >
                        <div>
                          {/* Card header */}
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`text-xs font-bold px-2.5 py-1 rounded-lg border flex items-center gap-1.5 ${badge.bg}`}>
                                <i className={badge.icon}></i>
                                <span>{post.platform === 'Twitter' ? 'Twitter / X' : post.platform}</span>
                              </span>

                              <span className={`text-xs font-medium px-2 py-0.5 rounded-md flex items-center gap-1 ${
                                timeInfo.isPast 
                                  ? 'bg-amber-100 text-amber-700' 
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}>
                                <i className="fa-regular fa-clock"></i>
                                <span>{timeInfo.relative}</span>
                              </span>

                              {post.isPeakTime && (
                                <span className="text-[10px] bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 rounded-md font-semibold flex items-center gap-1">
                                  <i className="fa-solid fa-bolt text-purple-500"></i> Peak Slot
                                </span>
                              )}

                              {post.youtubeNativeScheduled && (
                                <span className="text-[10px] bg-red-50 text-red-700 border border-red-200 px-2 py-0.5 rounded-md font-semibold flex items-center gap-1">
                                  <i className="fa-brands fa-youtube"></i> Pre-uploaded to YouTube
                                </span>
                              )}
                            </div>

                            <span className="text-xs text-slate-500">
                              {timeInfo.formatted}
                            </span>
                          </div>

                          {/* YouTube Metadata Bar */}
                          {post.platform === 'YouTube' && (
                            <div className="mb-2.5 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2 bg-red-50/50 border border-red-100 rounded-xl px-3 py-2 text-xs">
                                <div className="flex items-center gap-2 text-slate-700 font-semibold">
                                  <i className="fa-solid fa-film text-red-500"></i>
                                  <span>{post.videoTitle || 'Untitled Video'}</span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  {post.videoOriginalName ? (
                                    <span className="text-[11px] bg-white text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-md font-medium">
                                      <i className="fa-solid fa-file-video mr-1"></i>{post.videoOriginalName}
                                      {post.shortDurationSec ? ` (${post.shortDurationSec}s)` : ''}
                                    </span>
                                  ) : post.youtubeNativeScheduled ? (
                                    <a href={post.studioUrl || post.publishedUrl} target="_blank" rel="noreferrer" className="text-[11px] text-red-600 underline font-medium">
                                      View in YouTube Studio
                                    </a>
                                  ) : post.autoGenerateShort !== false ? (
                                    <span className="text-[11px] bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-md font-medium">
                                      <i className="fa-solid fa-wand-magic-sparkles mr-1"></i>Auto-Short on publish
                                    </span>
                                  ) : (
                                    <span className="text-[11px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-md font-medium">
                                      <i className="fa-solid fa-triangle-exclamation mr-1"></i>No video attached
                                    </span>
                                  )}

                                  {post.videoFilename && (
                                    <button
                                      type="button"
                                      onClick={() => setPreviewingQueueId(previewingQueueId === post.id ? null : post.id)}
                                      className="text-[11px] bg-slate-800 hover:bg-slate-900 text-white px-2 py-0.5 rounded-md font-medium transition"
                                    >
                                      <i className={`fa-solid ${previewingQueueId === post.id ? 'fa-eye-slash' : 'fa-play'} mr-1`}></i>
                                      {previewingQueueId === post.id ? 'Hide Preview' : 'Preview Short'}
                                    </button>
                                  )}

                                  <span className="text-[10px] uppercase bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md">
                                    {post.privacyStatus || 'private'}
                                  </span>
                                </div>
                              </div>

                              {previewingQueueId === post.id && post.videoFilename && (
                                <div className="bg-slate-900 rounded-xl p-2 flex justify-center">
                                  <video
                                    src={getVideoPreviewUrl(post.videoFilename)}
                                    controls
                                    className="max-h-72 rounded-lg"
                                  />
                                </div>
                              )}
                            </div>
                          )}

                          {/* Publish Error Banner if any */}
                          {post.publishError && (
                            <div className="mb-2.5 bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2 rounded-xl flex items-center gap-2">
                              <i className="fa-solid fa-circle-exclamation"></i>
                              <span>{post.publishError}</span>
                            </div>
                          )}

                          {/* Post Content */}
                          <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed mb-4 bg-slate-50/60 p-3 rounded-xl border border-slate-100">
                            {post.content}
                          </p>
                        </div>

                        {/* Card footer / Actions */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                          <span className={`text-[11px] ${post.content.length > limit ? 'text-red-500 font-bold' : 'text-slate-400'}`}>
                            {post.content.length} / {limit} chars
                          </span>

                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handlePublishNow(post.id)}
                              disabled={isPublishingThis}
                              className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-medium px-3 py-1 rounded-lg transition flex items-center gap-1 shadow-2xs"
                              title={post.platform === 'YouTube' ? 'Upload to YouTube now' : 'Publish right now'}
                            >
                              <i className={`fa-solid ${isPublishingThis ? 'fa-circle-notch fa-spin' : 'fa-paper-plane'} text-xs`}></i>
                              <span>{isPublishingThis ? 'Uploading...' : post.platform === 'YouTube' ? 'Upload Now' : 'Publish Now'}</span>
                            </button>

                            <button
                              onClick={() => handleEditClick(post)}
                              className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium px-2.5 py-1 rounded-lg transition flex items-center gap-1"
                              title="Edit post or reschedule"
                            >
                              <i className="fa-solid fa-pen-to-square"></i>
                              <span>Edit</span>
                            </button>

                            <button
                              onClick={() => handleDelete(post.id)}
                              className="text-red-500 hover:text-red-700 hover:bg-red-50 px-2 py-1 rounded-lg transition"
                              title="Delete from schedule"
                            >
                              <i className="fa-solid fa-trash-can"></i>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: SCHEDULE / COMPOSE POST */}
          {activeTab === 'compose' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm max-w-2xl mx-auto">
              <div className="flex justify-between items-center mb-5 pb-3 border-b border-slate-100">
                <div>
                  <h4 className="text-base font-bold text-slate-800">
                    {editingPostId ? 'Edit Scheduled Post' : 'Schedule a New Post'}
                  </h4>
                  <p className="text-xs text-slate-500">
                    Choose the target platform and pick an optimal publishing time
                  </p>
                </div>
                {editingPostId && (
                  <button
                    onClick={handleResetForm}
                    className="text-xs text-slate-500 hover:text-slate-800 bg-slate-100 px-2.5 py-1 rounded-lg transition"
                  >
                    Cancel Editing
                  </button>
                )}
              </div>

              <form onSubmit={handleFormSubmit} className="space-y-5">
                {/* Platform Selection */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                    Target Platform
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {[
                      { id: 'LinkedIn', label: 'LinkedIn', icon: 'fa-linkedin-in', color: 'hover:border-blue-500', active: 'border-blue-600 bg-blue-50/60 text-blue-800' },
                      { id: 'Twitter', label: 'Twitter / X', icon: 'fa-twitter', color: 'hover:border-sky-500', active: 'border-sky-600 bg-sky-50/60 text-sky-800' },
                      { id: 'Instagram', label: 'Instagram', icon: 'fa-instagram', color: 'hover:border-pink-500', active: 'border-pink-600 bg-pink-50/60 text-pink-800' },
                      { id: 'YouTube', label: 'YouTube', icon: 'fa-youtube', color: 'hover:border-red-500', active: 'border-red-600 bg-red-50/60 text-red-800' }
                    ].map(p => (
                      <button
                        type="button"
                        key={p.id}
                        onClick={() => handlePlatformChange(p.id)}
                        className={`p-3 border rounded-xl flex items-center justify-center gap-2 text-sm font-semibold transition ${
                          platform === p.id 
                            ? p.active 
                            : `border-slate-200 text-slate-600 ${p.color} bg-white`
                        }`}
                      >
                        <i className={`fa-brands ${p.icon}`}></i>
                        <span>{p.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* YouTube Connection + Video Upload Section */}
                {platform === 'YouTube' && (
                  <div className="bg-red-50/40 border border-red-200 rounded-xl p-4 space-y-4">
                    {/* OAuth Status Row */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-red-100">
                      <div className="flex items-center gap-2">
                        <i className="fa-brands fa-youtube text-red-600 text-lg"></i>
                        <div>
                          <p className="text-xs font-bold text-slate-800">
                            {ytStatus.connected
                              ? `Connected: ${ytStatus.channelTitle}`
                              : ytStatus.configured
                                ? 'YouTube OAuth Ready — Channel Not Connected'
                                : ytStatus.missing?.includes('PERSISTENT_BACKEND_NOT_SET')
                                  ? 'Persistent Node Backend Required for YouTube Uploads'
                                  : 'YouTube OAuth Credentials Needed in server/.env'}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {ytStatus.connected
                              ? 'Videos will upload directly to your YouTube channel.'
                              : ytStatus.configured
                                ? 'Click Connect YouTube to authorize video uploads.'
                                : ytStatus.missing?.includes('PERSISTENT_BACKEND_NOT_SET')
                                  ? 'Deploy server/ to Render or Railway and set VITE_API_URL in Vercel to enable live YouTube uploads & Short rendering.'
                                  : `Missing: ${(ytStatus.missing || []).join(', ')}`}
                          </p>
                        </div>
                      </div>

                      {ytStatus.connected ? (
                        <button
                          type="button"
                          onClick={handleDisconnectYouTube}
                          className="text-xs bg-white hover:bg-red-100 text-red-700 border border-red-200 px-3 py-1.5 rounded-lg font-semibold transition"
                        >
                          Disconnect
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleConnectYouTube}
                          className="text-xs bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 rounded-lg font-semibold transition flex items-center gap-1.5 shadow-2xs"
                        >
                          <i className="fa-brands fa-google"></i>
                          <span>Connect YouTube</span>
                        </button>
                      )}
                    </div>

                    {/* Video Title & Privacy */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label htmlFor="ytVideoTitle" className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                          YouTube Video Title
                        </label>
                        <input
                          id="ytVideoTitle"
                          type="text"
                          maxLength={100}
                          value={videoTitle}
                          onChange={(e) => setVideoTitle(e.target.value)}
                          placeholder="Auto-uses first line of description if left blank"
                          className="w-full p-2.5 border border-slate-300 rounded-xl text-sm bg-white focus:ring-2 focus:ring-red-400 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label htmlFor="ytPrivacy" className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                          Visibility
                        </label>
                        <select
                          id="ytPrivacy"
                          value={privacyStatus}
                          onChange={(e) => setPrivacyStatus(e.target.value)}
                          className="w-full p-2.5 border border-slate-300 rounded-xl text-sm bg-white focus:ring-2 focus:ring-red-400 focus:outline-none"
                        >
                          <option value="private">Private</option>
                          <option value="unlisted">Unlisted</option>
                          <option value="public">Public</option>
                        </select>
                      </div>
                    </div>

                    {/* AI Short Generator + Manual Video Picker */}
                    <div className="space-y-3">
                      <div className="bg-white border border-red-200 rounded-xl p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                              <i className="fa-solid fa-wand-magic-sparkles text-indigo-600"></i>
                              <span>Auto-Generate 9:16 YouTube Short (Free & Cross-Platform)</span>
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Creates a narrated vertical MP4 Short from your Title &amp; Description and attaches it automatically.
                            </p>
                          </div>

                          <select
                            aria-label="Voiceover style"
                            value={shortVoice}
                            onChange={(e) => setShortVoice(e.target.value)}
                            className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-slate-50 text-slate-700"
                          >
                            <option value="en-US-AndrewMultilingualNeural">Andrew (US Male)</option>
                            <option value="en-US-AriaNeural">Aria (US Female)</option>
                            <option value="en-GB-SoniaNeural">Sonia (UK Female)</option>
                            <option value="en-IN-NeerjaNeural">Neerja (IN Female)</option>
                          </select>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            onClick={handleGenerateShort}
                            disabled={isGeneratingShort || isUploadingVideo}
                            className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold px-3.5 py-2 rounded-xl transition flex items-center gap-2 shadow-2xs"
                          >
                            <i className={`fa-solid ${isGeneratingShort ? 'fa-circle-notch fa-spin' : 'fa-clapperboard'}`}></i>
                            <span>{isGeneratingShort ? 'Rendering 9:16 Short...' : 'Generate Short & Attach'}</span>
                          </button>

                          <label className="cursor-pointer bg-slate-50 hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold px-3.5 py-2 rounded-xl transition flex items-center gap-2">
                            <i className={`fa-solid ${isUploadingVideo ? 'fa-circle-notch fa-spin text-red-500' : 'fa-upload text-red-500'}`}></i>
                            <span>{isUploadingVideo ? 'Attaching...' : videoOriginalName ? 'Replace with Custom Video' : 'Or Upload Custom Video'}</span>
                            <input
                              type="file"
                              accept="video/*"
                              onChange={handleVideoFileChange}
                              disabled={isUploadingVideo || isGeneratingShort}
                              className="hidden"
                            />
                          </label>
                        </div>

                        {!videoPath && (
                          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                            <input
                              type="checkbox"
                              checked={autoGenerateShort}
                              onChange={(e) => setAutoGenerateShort(e.target.checked)}
                              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                            />
                            <span>Auto-generate &amp; attach Short automatically when clicking <strong>Add Post to Queue</strong></span>
                          </label>
                        )}

                        {videoOriginalName && (
                          <div className="space-y-2 pt-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 rounded-lg font-medium flex items-center gap-1.5">
                                <i className="fa-solid fa-file-video"></i>
                                <span>{videoOriginalName}</span>
                              </span>
                              {shortMeta && (
                                <span className="text-[11px] bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-1 rounded-lg font-medium">
                                  {shortMeta.durationSec}s • {shortMeta.sceneCount} scenes • {shortMeta.ttsProvider}
                                </span>
                              )}
                            </div>

                            {previewUrl && (
                              <div className="bg-slate-900 rounded-xl p-2 flex justify-center">
                                <video src={previewUrl} controls className="max-h-64 rounded-lg" />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Optional Native YouTube Schedule Toggle */}
                    {ytStatus.connected && (videoPath || autoGenerateShort) && !editingPostId && (
                      <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                        <input
                          type="checkbox"
                          checked={useYouTubeNativeSchedule}
                          onChange={(e) => setUseYouTubeNativeSchedule(e.target.checked)}
                          className="rounded border-slate-300 text-red-600 focus:ring-red-500"
                        />
                        <span>Upload to YouTube immediately and use YouTube's native <code>publishAt</code> schedule</span>
                      </label>
                    )}
                  </div>
                )}

                {/* Content Textarea */}
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label htmlFor="modalContent" className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      {platform === 'YouTube' ? 'Video Description / Script' : 'Post Content'}
                    </label>
                    <span className={`text-xs ${isOverLimit ? 'text-red-600 font-bold' : 'text-slate-400'}`}>
                      {content.length} / {charLimit} characters
                      {isOverLimit && ' (Limit exceeded!)'}
                    </span>
                  </div>
                  <textarea
                    id="modalContent"
                    rows="6"
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder={platform === 'YouTube' ? 'Enter your YouTube video description, timestamps, and hashtags...' : 'Draft or paste your content here...'}
                    className={`w-full p-3.5 border rounded-xl text-sm text-slate-800 resize-none focus:outline-none focus:ring-2 ${
                      isOverLimit 
                        ? 'border-red-300 focus:ring-red-400 bg-red-50/20' 
                        : 'border-slate-300 focus:ring-indigo-500 bg-white'
                    }`}
                  ></textarea>
                </div>

                {/* Smart Peak Engagement Suggestions */}
                <div className="bg-indigo-50/60 border border-indigo-100 rounded-xl p-3.5">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                      <i className="fa-solid fa-wand-magic-sparkles text-indigo-600"></i>
                      <span>AI Peak Engagement Recommendations ({platform})</span>
                    </span>
                    <span className="text-[10px] text-indigo-600 font-medium">High Algorithm Reach</span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(PEAK_HOURS[platform] || []).map(slot => (
                      <button
                        type="button"
                        key={slot.time}
                        onClick={() => handleApplyPeakSlot(slot.time)}
                        className={`text-xs px-2.5 py-1.5 rounded-lg border transition flex items-center gap-1.5 ${
                          scheduledTime === slot.time
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs font-semibold'
                            : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-100/60'
                        }`}
                        title={slot.tag}
                      >
                        <i className="fa-solid fa-bolt text-[10px]"></i>
                        <span>{slot.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Date & Time Picker */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="scheduledDate" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Publish Date
                    </label>
                    <input
                      type="date"
                      id="scheduledDate"
                      min={todayStr}
                      value={scheduledDate}
                      onChange={(e) => setScheduledDate(e.target.value)}
                      className="w-full p-2.5 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white text-slate-700"
                      required
                    />
                  </div>

                  <div>
                    <label htmlFor="scheduledTime" className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Publish Time (24h)
                    </label>
                    <input
                      type="time"
                      id="scheduledTime"
                      value={scheduledTime}
                      onChange={(e) => {
                        setScheduledTime(e.target.value);
                        setIsPeakTime(false);
                      }}
                      className="w-full p-2.5 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none bg-white text-slate-700"
                      required
                    />
                  </div>
                </div>

                {/* Submit button */}
                <div className="pt-2 flex items-center gap-3">
                  <button
                    type="submit"
                    disabled={isUploadingVideo || isGeneratingShort || isSubmitting}
                    className="flex-1 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-semibold py-3 rounded-xl transition duration-150 flex items-center justify-center gap-2 shadow-md shadow-indigo-100"
                  >
                    <i className={`fa-solid ${(isSubmitting || isGeneratingShort) ? 'fa-circle-notch fa-spin' : 'fa-calendar-check'}`}></i>
                    <span>
                      {isSubmitting
                        ? (platform === 'YouTube' && !videoPath && autoGenerateShort ? 'Generating Short & Scheduling...' : 'Scheduling...')
                        : editingPostId
                          ? 'Update Scheduled Post'
                          : platform === 'YouTube' && useYouTubeNativeSchedule
                            ? 'Upload & Schedule on YouTube'
                            : 'Add Post to Queue'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResetForm}
                    className="px-4 py-3 border border-slate-200 text-slate-600 hover:bg-slate-100 rounded-xl font-medium text-sm transition"
                  >
                    Clear
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB 3: PUBLISHED HISTORY */}
          {activeTab === 'history' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
                  <i className="fa-solid fa-filter text-slate-400"></i>
                  <span>Filter:</span>
                  {['All', 'LinkedIn', 'Twitter', 'Instagram', 'YouTube'].map(plat => (
                    <button
                      key={plat}
                      onClick={() => setFilterPlatform(plat)}
                      className={`px-2.5 py-1 rounded-lg transition text-xs ${
                        filterPlatform === plat 
                          ? 'bg-indigo-600 text-white shadow-2xs' 
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {plat === 'Twitter' ? 'Twitter / X' : plat}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-slate-400 font-medium">
                  {filteredPublished.length} posts published
                </span>
              </div>

              {filteredPublished.length === 0 ? (
                <div className="bg-white rounded-2xl border-2 border-dashed border-slate-200 p-12 text-center my-6">
                  <div className="w-14 h-14 bg-emerald-50 text-emerald-500 rounded-full flex items-center justify-center mx-auto mb-3 text-2xl">
                    <i className="fa-solid fa-circle-check"></i>
                  </div>
                  <h4 className="text-base font-bold text-slate-800 mb-1">No published history yet</h4>
                  <p className="text-xs text-slate-500 max-w-md mx-auto mb-4">
                    Posts will appear here after they are published either automatically at their scheduled time or immediately using "Publish Now".
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4">
                  {filteredPublished.map(post => {
                    const badge = getPlatformBadge(post.platform);
                    const pubDate = post.publishedAt 
                      ? new Date(post.publishedAt).toLocaleString() 
                      : `${post.scheduledDate} ${post.scheduledTime}`;

                    return (
                      <div 
                        key={post.id}
                        className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs flex flex-col justify-between"
                      >
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                            <div className="flex items-center gap-2">
                              <span className={`text-xs font-bold px-2.5 py-1 rounded-lg border flex items-center gap-1.5 ${badge.bg}`}>
                                <i className={badge.icon}></i>
                                <span>{post.platform === 'Twitter' ? 'Twitter / X' : post.platform}</span>
                              </span>
                              {post.videoTitle && (
                                <span className="text-xs font-semibold text-slate-700">{post.videoTitle}</span>
                              )}
                            </div>

                            <span className="text-xs text-emerald-600 font-medium flex items-center gap-1">
                              <i className="fa-solid fa-circle-check"></i> Published: {pubDate}
                            </span>
                          </div>

                          <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed mb-3 bg-slate-50/60 p-3 rounded-xl border border-slate-100">
                            {post.content}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                          <span className="text-slate-400 text-[11px]">
                            {post.content.length} characters
                          </span>

                          <div className="flex items-center gap-2">
                            {post.platform === 'YouTube' && post.privacyStatus && (
                              <span className="text-[10px] uppercase bg-slate-100 text-slate-600 px-2 py-1 rounded-md font-semibold">
                                {post.privacyStatus}
                              </span>
                            )}
                            {post.publishedUrl && (
                              <a
                                href={post.publishedUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 px-2.5 py-1 rounded-lg transition flex items-center gap-1 font-medium"
                              >
                                <i className="fa-brands fa-youtube"></i>
                                <span>Watch on YouTube</span>
                              </a>
                            )}
                            {post.studioUrl && (
                              <a
                                href={post.studioUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200 px-2.5 py-1 rounded-lg transition flex items-center gap-1 font-medium"
                              >
                                <i className="fa-solid fa-sliders"></i>
                                <span>Studio</span>
                              </a>
                            )}

                            <button
                              onClick={() => handleRequeue(post)}
                              className="text-xs text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2.5 py-1 rounded-lg transition flex items-center gap-1"
                              title="Schedule this post again for a new time"
                            >
                              <i className="fa-solid fa-repeat"></i>
                              <span>Re-schedule</span>
                            </button>

                            <button
                              onClick={() => handleDelete(post.id)}
                              className="text-slate-400 hover:text-red-600 px-2 py-1 rounded-lg transition"
                              title="Delete from history"
                            >
                              <i className="fa-solid fa-trash-can"></i>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-slate-200 bg-white flex justify-between items-center text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>Scheduler Queue Engine active</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl transition"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  );
}

export default SchedulerModal;
