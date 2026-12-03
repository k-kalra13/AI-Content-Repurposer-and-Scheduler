import React, { useState, useEffect, useCallback } from 'react';
import Header from './Header';
import ContentForm from './ContentForm';
import OutputStream from './OutputStream';
import SchedulerModal from './SchedulerModal';
import { 
  API_BASE_URL,
  getScheduledPosts, 
  addScheduledPost, 
  batchSchedulePosts, 
  updateScheduledPost, 
  deleteScheduledPost, 
  publishPostNow,
  getNextPeakSlot
} from './schedulerService';

function App() {
  const [rawThoughts, setRawThoughts] = useState('');
  const [selectedPlatforms, setSelectedPlatforms] = useState([]);
  const [wordCount, setWordCount] = useState('medium');
  const [isProcessing, setIsProcessing] = useState(false);
  const [generatedContent, setGeneratedContent] = useState(null);
  const [repurposeError, setRepurposeError] = useState(null);

  // Scheduler states
  const [isSchedulerOpen, setIsSchedulerOpen] = useState(false);
  const [schedulerDraft, setSchedulerDraft] = useState(null);
  const [scheduledPosts, setScheduledPosts] = useState([]);
  const [toastNotification, setToastNotification] = useState(null);

  const showNotification = useCallback((message) => {
    setToastNotification(message);
    setTimeout(() => setToastNotification(null), 4000);
  }, []);

  // Load scheduled posts on mount
  const refreshScheduledPosts = useCallback(async () => {
    const posts = await getScheduledPosts();
    setScheduledPosts(posts);
  }, []);

  useEffect(() => {
    refreshScheduledPosts();
  }, [refreshScheduledPosts]);

  // Background auto-publisher: check if any scheduled post has reached its scheduled time
  useEffect(() => {
    const interval = setInterval(async () => {
      const now = new Date();
      let hasChanges = false;

      for (const post of scheduledPosts) {
        if (
          post.status === 'scheduled' &&
          !post.publishError &&
          post.scheduledDateTime &&
          new Date(post.scheduledDateTime) <= now
        ) {
          try {
            await publishPostNow(post.id);
            hasChanges = true;
            showNotification(`🚀 Post scheduled for ${post.platform} is now live!`);
          } catch (err) {
            console.warn(`Auto-publish skipped for ${post.id}:`, err.message);
            hasChanges = true;
          }
        }
      }

      if (hasChanges) {
        await refreshScheduledPosts();
      }
    }, 25000);

    return () => clearInterval(interval);
  }, [scheduledPosts, refreshScheduledPosts, showNotification]);

  // Repurposer Generation Handler
  const generateContent = async () => {
    if (!rawThoughts.trim()) {
      alert('Please type or paste your thoughts into the box first!');
      return;
    }
    if (selectedPlatforms.length === 0) {
      alert('Please choose at least one target social media platform.');
      return;
    }

    setIsProcessing(true);
    setGeneratedContent(null);
    setRepurposeError(null);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 35000);

    try {
      const repurposeUrl = import.meta.env.PROD ? '/api/repurpose' : `${API_BASE_URL}/repurpose`;
      const response = await fetch(repurposeUrl, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          rawThoughts: rawThoughts.trim(),
          platforms: selectedPlatforms,
          wordCount: wordCount
        })
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Repurposing request failed');
      }

      const data = await response.json();
      setGeneratedContent(data);
    } catch (error) {
      console.error("Failed to fetch:", error);
      const message = error.name === 'AbortError'
        ? 'AI generation timed out after 35s. Please try again.'
        : (error.message || 'Failed to connect to the repurposing server.');
      setRepurposeError(message);
    } finally {
      clearTimeout(timeoutId);
      setIsProcessing(false);
    }
  };

  // Schedule action from an individual repurposed card
  const handleScheduleSinglePost = (post) => {
    setSchedulerDraft({
      platform: post.platform,
      content: post.content
    });
    setIsSchedulerOpen(true);
  };

  // Batch schedule all generated posts at optimal peak times
  const handleBatchSchedule = async (platformPosts) => {
    const toSchedule = platformPosts.map(p => {
      const peak = getNextPeakSlot(p.platform);
      return {
        platform: p.platform,
        content: p.content,
        scheduledDate: peak.date,
        scheduledTime: peak.time,
        isPeakTime: true
      };
    });

    await batchSchedulePosts(toSchedule);
    await refreshScheduledPosts();
    showNotification(`⚡ Successfully queued all ${platformPosts.length} posts at peak algorithm times!`);
  };

  // Add a post
  const handleAddPost = async (postData) => {
    const created = await addScheduledPost(postData);
    await refreshScheduledPosts();
    return created;
  };

  // Update a post
  const handleUpdatePost = async (id, updates) => {
    await updateScheduledPost(id, updates);
    await refreshScheduledPosts();
  };

  // Delete a post
  const handleDeletePost = async (id) => {
    await deleteScheduledPost(id);
    await refreshScheduledPosts();
  };

  // Publish a post immediately
  const handlePublishNow = async (id) => {
    await publishPostNow(id);
    await refreshScheduledPosts();
  };

  const queuedCount = scheduledPosts.filter(p => p.status === 'scheduled').length;

  return (
    <div className="bg-slate-50 text-slate-800 font-sans min-h-screen flex flex-col">
      {/* Global Notification Toast */}
      {toastNotification && (
        <div className="fixed top-5 right-5 z-50 bg-slate-900 text-white text-xs font-semibold py-2.5 px-4 rounded-xl shadow-xl border border-slate-700 flex items-center gap-2 animate-in slide-in-from-top duration-200">
          <i className="fa-solid fa-bell text-indigo-400"></i>
          <span>{toastNotification}</span>
        </div>
      )}

      <Header 
        onOpenScheduler={() => {
          setSchedulerDraft(null);
          setIsSchedulerOpen(true);
        }} 
        scheduledCount={queuedCount}
      />

      <main className="flex-grow container mx-auto px-4 py-8 max-w-6xl">
        <div className="text-center mb-8">
          <h2 className="text-3xl font-extrabold text-slate-900 mb-2">
            Turn Brain Dumps into Polished Social Content & Schedules
          </h2>
          <p className="text-slate-600 max-w-2xl mx-auto">
            Type your unstructured thoughts freely. Our AI engine will fix grammar, tailor your content for each platform, and schedule them at peak engagement times.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <ContentForm 
            rawThoughts={rawThoughts}
            setRawThoughts={setRawThoughts}
            selectedPlatforms={selectedPlatforms}
            setSelectedPlatforms={setSelectedPlatforms}
            wordCount={wordCount}
            setWordCount={setWordCount}
            onGenerate={generateContent}
            isProcessing={isProcessing}
          />
          <OutputStream 
            isProcessing={isProcessing}
            generatedContent={generatedContent}
            repurposeError={repurposeError}
            onRetry={generateContent}
            selectedPlatforms={selectedPlatforms}
            onSchedulePost={handleScheduleSinglePost}
            onBatchSchedule={handleBatchSchedule}
            scheduledPosts={scheduledPosts}
          />
        </div>
      </main>
      
      {isSchedulerOpen && (
        <SchedulerModal 
          onClose={() => {
            setIsSchedulerOpen(false);
            setSchedulerDraft(null);
          }}
          posts={scheduledPosts}
          onAddPost={handleAddPost}
          onUpdatePost={handleUpdatePost}
          onDeletePost={handleDeletePost}
          onPublishNow={handlePublishNow}
          initialDraft={schedulerDraft}
          onClearDraft={() => setSchedulerDraft(null)}
        />
      )}

      <footer className="text-center py-4 text-xs text-slate-400 border-t border-slate-200/60 bg-white">
        AI Content Repurposer & Scheduler &copy; 2026. Built with Clean AI Formatting & Smart Queue Engine.
      </footer>
    </div>
  );
}

export default App;
