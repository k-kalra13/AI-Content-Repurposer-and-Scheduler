const RAW_SERVER_URL = (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:5000' : '')).replace(/\/$/, '');
export const SERVER_BASE_URL = RAW_SERVER_URL;
export const API_BASE_URL = `${RAW_SERVER_URL}/api`;
const STORAGE_KEY = 'ai_content_repurposer_scheduled_posts';

// Initial starter posts if no posts are present in server or localStorage
const INITIAL_DEMO_POSTS = [
  {
    id: 'demo-linkedin-1',
    platform: 'LinkedIn',
    content: "Consistency beats intensity every single time.\n\nSmall daily improvements compound into exponential career growth. Focus on building sustainable professional habits rather than burning out on occasional sprints.\n\nWhat daily habit has accelerated your career the most? 💼\n\n#Leadership #CareerGrowth #ProfessionalDevelopment #Productivity",
    scheduledDate: new Date(Date.now() + 3600 * 1000 * 3).toISOString().split('T')[0],
    scheduledTime: '10:00',
    scheduledDateTime: new Date(Date.now() + 3600 * 1000 * 3).toISOString(),
    status: 'scheduled',
    isPeakTime: true,
    createdAt: new Date().toISOString()
  },
  {
    id: 'demo-twitter-1',
    platform: 'Twitter',
    content: "Coding is like going to the gym. You don't see results on Day 1, but 6 months later you look back and realize you built an entire stack.\n\nSmall daily reps beat sporadic intensity every time. 🚀 #buildinpublic #dev",
    scheduledDate: new Date(Date.now() + 3600 * 1000 * 24).toISOString().split('T')[0],
    scheduledTime: '14:30',
    scheduledDateTime: new Date(Date.now() + 3600 * 1000 * 24).toISOString(),
    status: 'scheduled',
    isPeakTime: true,
    createdAt: new Date().toISOString()
  }
];

export const PEAK_HOURS = {
  LinkedIn: [
    { time: '09:00', label: 'Morning Commute (09:00 AM)', tag: 'Highest B2B Open Rates' },
    { time: '13:00', label: 'Midday Lunch Break (01:00 PM)', tag: 'Executive Catch-up' },
    { time: '17:30', label: 'End of Workday (05:30 PM)', tag: 'Wrap-up Browsing' }
  ],
  Twitter: [
    { time: '08:30', label: 'Morning Briefing (08:30 AM)', tag: 'News & Tech Trends' },
    { time: '12:30', label: 'Lunchtime Scroll (12:30 PM)', tag: 'High Retweet Speed' },
    { time: '19:00', label: 'Evening Prime (07:00 PM)', tag: 'Viral Discussion Peak' }
  ],
  Instagram: [
    { time: '11:30', label: 'Lunch Break (11:30 AM)', tag: 'Stories & Reels Peak' },
    { time: '15:30', label: 'Afternoon Pick-up (03:30 PM)', tag: 'High Casual Scroll' },
    { time: '20:00', label: 'Evening Prime (08:00 PM)', tag: 'Maximum Community Engagement' }
  ],
  YouTube: [
    { time: '14:00', label: 'Afternoon Drop (02:00 PM)', tag: 'Pre-Evening Indexing' },
    { time: '17:00', label: 'After-Work Peak (05:00 PM)', tag: 'High Shorts & Long-form Views' },
    { time: '20:00', label: 'Evening Prime (08:00 PM)', tag: 'Peak Watch Time' }
  ]
};

export const PLATFORM_LIMITS = {
  Twitter: 280,
  LinkedIn: 3000,
  Instagram: 2200,
  YouTube: 5000
};

// Calculate next optimal slot for a platform
export function getNextPeakSlot(platform = 'LinkedIn') {
  const slots = PEAK_HOURS[platform] || PEAK_HOURS.LinkedIn;
  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];

  for (const slot of slots) {
    const [h, m] = slot.time.split(':').map(Number);
    const candidate = new Date(now);
    candidate.setHours(h, m, 0, 0);

    // If candidate is at least 20 minutes in the future today
    if (candidate.getTime() - now.getTime() > 20 * 60 * 1000) {
      return {
        date: todayStr,
        time: slot.time,
        label: `Today at ${slot.time} (${slot.tag})`,
        isPeak: true
      };
    }
  }

  // Otherwise, first peak slot tomorrow
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().split('T')[0];
  const firstSlot = slots[0];

  return {
    date: tomorrowStr,
    time: firstSlot.time,
    label: `Tomorrow at ${firstSlot.time} (${firstSlot.tag})`,
    isPeak: true
  };
}

// Local storage helpers
function getLocalPosts() {
  try {
    const item = localStorage.getItem(STORAGE_KEY);
    if (!item) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_DEMO_POSTS));
      return INITIAL_DEMO_POSTS;
    }
    return JSON.parse(item);
  } catch (err) {
    console.error('Failed to parse local storage posts:', err);
    return INITIAL_DEMO_POSTS;
  }
}

function setLocalPosts(posts) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(posts));
  } catch (err) {
    console.error('Failed to save posts to local storage:', err);
  }
}

// Sort helper: upcoming first, then published descending
function sortPosts(posts) {
  return [...posts].sort((a, b) => {
    if (a.status === 'scheduled' && b.status === 'scheduled') {
      return new Date(a.scheduledDateTime || a.scheduledDate) - new Date(b.scheduledDateTime || b.scheduledDate);
    }
    if (a.status === 'scheduled') return -1;
    if (b.status === 'scheduled') return 1;
    return new Date(b.publishedAt || b.createdAt) - new Date(a.publishedAt || a.createdAt);
  });
}

// API Service functions with resilient LocalStorage fallback
export async function getScheduledPosts() {
  try {
    const response = await fetch(`${API_BASE_URL}/schedule`, {
      headers: { 'Accept': 'application/json' }
    });
    if (response.ok) {
      const serverPosts = await response.json();
      setLocalPosts(serverPosts);
      return sortPosts(serverPosts);
    }
  } catch {
    // Backend offline or unreachable, fall back to local storage
  }
  return sortPosts(getLocalPosts());
}

export async function addScheduledPost(postData) {
  const { platform, content, scheduledDate, scheduledTime, isPeakTime } = postData;
  const scheduledDateTime = new Date(`${scheduledDate}T${scheduledTime}:00`).toISOString();

  const newPost = {
    id: `post-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    platform,
    content: content.trim(),
    scheduledDate,
    scheduledTime,
    scheduledDateTime,
    status: 'scheduled',
    isPeakTime: Boolean(isPeakTime),
    createdAt: new Date().toISOString()
  };

  let response;
  try {
    response = await fetch(`${API_BASE_URL}/schedule`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(postData)
    });
  } catch {
    response = null;
  }

  // Fallback to localStorage when backend is offline or scheduler endpoints aren't mounted (e.g. Vercel serverless mode)
  if (!response || response.status === 404 || response.status === 405) {
    const current = getLocalPosts();
    const updated = [...current, newPost];
    setLocalPosts(updated);
    return newPost;
  }

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error || 'Failed to schedule post on server');
  }

  const saved = await response.json();
  const current = getLocalPosts();
  setLocalPosts([...current, saved]);
  return saved;
}

export async function batchSchedulePosts(postsArray) {
  try {
    const response = await fetch(`${API_BASE_URL}/schedule/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ posts: postsArray })
    });
    if (response.ok) {
      const data = await response.json();
      const current = getLocalPosts();
      setLocalPosts([...current, ...data.posts]);
      return data.posts;
    }
  } catch {
    // Fall back to local storage
  }

  const created = postsArray.map(item => {
    const scheduledDateTime = new Date(`${item.scheduledDate}T${item.scheduledTime}:00`).toISOString();
    return {
      id: `post-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      platform: item.platform,
      content: item.content.trim(),
      scheduledDate: item.scheduledDate,
      scheduledTime: item.scheduledTime,
      scheduledDateTime,
      status: 'scheduled',
      isPeakTime: Boolean(item.isPeakTime),
      createdAt: new Date().toISOString()
    };
  });

  const current = getLocalPosts();
  setLocalPosts([...current, ...created]);
  return created;
}

export async function updateScheduledPost(id, updates) {
  try {
    const response = await fetch(`${API_BASE_URL}/schedule/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });
    if (response.ok) {
      const updated = await response.json();
      const current = getLocalPosts();
      setLocalPosts(current.map(p => p.id === id ? updated : p));
      return updated;
    }
  } catch {
    // Fall back
  }

  const current = getLocalPosts();
  let updatedPost = null;
  const updatedList = current.map(p => {
    if (p.id === id) {
      const updatedDate = updates.scheduledDate || p.scheduledDate;
      const updatedTime = updates.scheduledTime || p.scheduledTime;
      const scheduledDateTime = (updatedDate && updatedTime) 
        ? new Date(`${updatedDate}T${updatedTime}:00`).toISOString()
        : p.scheduledDateTime;

      updatedPost = {
        ...p,
        ...updates,
        scheduledDateTime,
        updatedAt: new Date().toISOString()
      };
      return updatedPost;
    }
    return p;
  });

  setLocalPosts(updatedList);
  return updatedPost;
}

export async function deleteScheduledPost(id) {
  try {
    const response = await fetch(`${API_BASE_URL}/schedule/${id}`, {
      method: 'DELETE'
    });
    if (response.ok) {
      const current = getLocalPosts();
      setLocalPosts(current.filter(p => p.id !== id));
      return true;
    }
  } catch {
    // Fall back
  }

  const current = getLocalPosts();
  setLocalPosts(current.filter(p => p.id !== id));
  return true;
}

export async function publishPostNow(id) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}/schedule/${id}/publish`, {
      method: 'POST'
    });
  } catch {
    response = null;
  }

  if (!response || response.status === 404 || response.status === 405) {
    const current = getLocalPosts();
    let published = null;
    const updatedList = current.map(p => {
      if (p.id === id) {
        published = {
          ...p,
          status: 'published',
          publishedAt: new Date().toISOString()
        };
        return published;
      }
      return p;
    });

    setLocalPosts(updatedList);
    return published;
  }

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error || 'Failed to publish post');
  }

  const data = await response.json();
  const current = getLocalPosts();
  setLocalPosts(current.map(p => p.id === id ? data.post : p));
  return data.post;
}

// ================= YOUTUBE CONNECTION & VIDEO UPLOAD HELPERS ================= //

export async function getYouTubeStatus() {
  try {
    const response = await fetch(`${API_BASE_URL}/youtube/status`);
    if (response.ok) {
      return await response.json();
    }
  } catch {
    // Server offline
  }
  return {
    configured: false,
    connected: false,
    missing: [SERVER_BASE_URL ? 'SERVER_OFFLINE' : 'PERSISTENT_BACKEND_NOT_SET'],
    redirectUri: SERVER_BASE_URL ? `${SERVER_BASE_URL}/auth/youtube/callback` : '',
    channelTitle: null
  };
}

export function getYouTubeAuthUrl() {
  return `${SERVER_BASE_URL}/auth/youtube`;
}

export async function disconnectYouTube() {
  const response = await fetch(`${API_BASE_URL}/youtube/disconnect`, {
    method: 'POST'
  });
  if (!response.ok) {
    throw new Error('Failed to disconnect YouTube');
  }
  return await response.json();
}

export async function uploadVideoFile(file) {
  const formData = new FormData();
  formData.append('video', file);

  const response = await fetch(`${API_BASE_URL}/upload-video`, {
    method: 'POST',
    body: formData
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error || 'Failed to upload video file');
  }

  return await response.json();
}

export async function generateYouTubeShort({ title, description, voice }) {
  const response = await fetch(`${API_BASE_URL}/youtube/generate-short`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, description, voice })
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error || 'Failed to generate YouTube Short');
  }

  return await response.json();
}

export function getVideoPreviewUrl(videoFilename) {
  if (!videoFilename) return null;
  return `${API_BASE_URL}/uploads/${encodeURIComponent(videoFilename)}`;
}

// Friendly relative time formatter
export function formatScheduledTime(dateStr, timeStr, dateTimeStr) {
  if (!dateStr || !timeStr) return '';
  const target = dateTimeStr ? new Date(dateTimeStr) : new Date(`${dateStr}T${timeStr}:00`);
  const now = new Date();
  const diffMs = target.getTime() - now.getTime();
  const diffMins = Math.round(diffMs / (60 * 1000));
  const diffHours = Math.round(diffMs / (3600 * 1000));
  const diffDays = Math.round(diffMs / (24 * 3600 * 1000));

  const [, month, day] = dateStr.split('-');
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const formattedDate = `${monthNames[parseInt(month, 10) - 1]} ${parseInt(day, 10)}`;

  let [hours, minutes] = timeStr.split(':');
  const h = parseInt(hours, 10);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const displayHour = h % 12 || 12;
  const formattedTime = `${displayHour}:${minutes} ${ampm}`;

  if (diffMs < 0) {
    return {
      relative: 'Past due (queued to publish)',
      formatted: `${formattedDate} at ${formattedTime}`,
      isPast: true
    };
  }

  if (diffMins < 60) {
    return {
      relative: `In ${diffMins} min${diffMins === 1 ? '' : 's'}`,
      formatted: `${formattedDate} at ${formattedTime}`,
      isPast: false
    };
  }

  if (diffHours < 24 && target.getDate() === now.getDate()) {
    return {
      relative: `Today in ${diffHours} hr${diffHours === 1 ? '' : 's'}`,
      formatted: `Today at ${formattedTime}`,
      isPast: false
    };
  }

  if (diffDays === 1 || (diffHours < 48 && target.getDate() === now.getDate() + 1)) {
    return {
      relative: 'Tomorrow',
      formatted: `Tomorrow at ${formattedTime}`,
      isPast: false
    };
  }

  return {
    relative: `In ${diffDays} days`,
    formatted: `${formattedDate} at ${formattedTime}`,
    isPast: false
  };
}
